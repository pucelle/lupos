import ts from 'typescript'
import {Interpolator, Modifier, transformContext} from '../../../core'
import {TemplateSlotPlaceholder} from '../../../lupos-ts-module'
import {fixedEntries, FixedEntry, foldLiteral, isStaticLiteral} from '../../expression'
import {getExplicitProperties, hasBindingReference} from '../../props'
import type {BindingSlotParser} from '../slots/binding'
import {formatStyleValue} from './style'


/** A statically known set of writes with no externally visible binding instance. */
export class FixedBinding {

	/** Original slot owns the target and the render inputs. */
	private slot: BindingSlotParser

	/** A single modified name uses the normal string interpolation path. */
	private entries: FixedEntry[] | null

	private constructor(slot: BindingSlotParser, entries: FixedEntry[] | null) {
		this.slot = slot
		this.entries = entries
	}

	/** Keep the runtime binding for references, dynamic constructors and unknown key sets. */
	static create(slot: BindingSlotParser): FixedBinding | null {
		let {node, name, modifiers} = slot
		if (slot.prefix !== ':' || !['props', 'class', 'style'].includes(name)
			|| TemplateSlotPlaceholder.isCompleteSlotIndex(node.tagName!)
			|| hasBindingReference(node, slot.attr)) {
			return null
		}

		if (modifiers.length && name !== 'props') {
			return new FixedBinding(slot, null)
		}

		let raw = slot.getFirstRawValueNode()
		let excluded = name === 'props' ? getExplicitProperties(node) : []
		let entries = raw && !slot.strings && fixedEntries(raw, excluded)
		if (!entries) {
			return null
		}

		if (name === 'props' && entries.length) {
			Modifier.addImport('PropsBinding', 'lupos.html')
			if (TemplateSlotPlaceholder.isComponent(node.tagName!)) {
				slot.tree.refAsComponent(node)
			}
		}

		return new FixedBinding(slot, entries)
	}

	/** Evaluate dynamic members in source order at the render site. */
	outputUpdate() {
		let slot = this.slot
		if (!this.entries) {
			let value = slot.outputValue().joint
			return this.write(slot.modifiers[0], value, slot.shouldUpdateDynamically())
		}

		let updates: (ts.Statement | ts.Expression)[] = []
		let mixed = this.entries.some(item => !isStaticLiteral(item.value))
		for (let {name, value} of this.entries) {
			let literal = isStaticLiteral(value)
			let input = literal ? foldLiteral(value) : slot.outputCustomValue(Interpolator.outputSelfUnique(value) as ts.Expression)
			// Keep mixed keys in source order, including shorthand and longhand styles.
			updates.push(this.write(name, input, mixed))
		}

		return updates
	}

	/** Compare individual class and style values, including undefined on initial hydration. */
	private write(name: string, value: ts.Expression, dynamic: boolean) {
		let f = transformContext.factory
		let slot = this.slot
		let key = f.createStringLiteral(name)
		let node = f.createIdentifier(slot.getRefedNodeName())

		if (slot.name === 'props') {
			let component = slot.tree.getRefedComponentName(slot.node)
			return f.createCallExpression(f.createPropertyAccessExpression(f.createIdentifier('PropsBinding'), '$set'),
				undefined, [component ? f.createIdentifier(component) : node, key, value, component ? f.createTrue() : f.createFalse()])
		}

		let isClass = slot.name === 'class'
		let target = f.createPropertyAccessExpression(node, isClass ? 'classList' : 'style')
		let method = f.createPropertyAccessExpression(target, isClass ? 'toggle' : 'setProperty')
		let formatted = isClass
			? f.createLogicalNot(f.createLogicalNot(value))
			: formatStyleValue(value, slot.modifiers[1])

		if (!isClass && formatted === value && !ts.isStringLiteralLike(value)) {
			formatted = f.createBinaryExpression(value, ts.SyntaxKind.QuestionQuestionToken, f.createStringLiteral(''))
		}
		let apply = f.createCallExpression(method, undefined, [key, formatted])
		if (!dynamic) {
			return apply
		}

		let latest = f.createIdentifier(slot.tree.makeUniqueLatestName())
		return f.createIfStatement(f.createStrictInequality(latest, value), f.createBlock([
			f.createExpressionStatement(apply),
			f.createExpressionStatement(f.createAssignment(latest, value)),
		], true))
	}
}
