import type ts from 'typescript'
import {Modifier, transformContext} from '../../../core'
import {TemplatePartType} from '../../../lupos-ts-module'
import {hasAwaitInputs} from '../../control-tracking'
import {FlowControlBase} from './base'


/** Emits an await expression as a lifecycle-managed content slot. */
export class AwaitFlowControl extends FlowControlBase {

	/** The generated slot variable. */
	private slotVariableName!: string

	/** Creates the slot at its hydration boundary. */
	private templateSlotGetter!: () => ts.Expression

	/** The optional fallback maker. */
	private templateName: string | null = null

	/** The promise expression in the containing template. */
	private promiseIndex: number | null = null

	/** The last promise when the fallback has no inputs of its own. */
	private latest?: string

	override preInit() {
		this.slotVariableName = this.slot.makeSlotName()
		this.promiseIndex = this.getAttrValueIndex(this.node)

		if (!hasAwaitInputs(this.node) && this.promiseIndex !== null
			&& !this.template.values.isTransferableAt(this.promiseIndex)
		) {
			this.latest = this.tree.makeUniqueLatestName()
		}

		if (this.node.children.length) {
			let tree = this.tree.separateChildrenAsSubTree(this.node)
			this.templateName = tree.makeTemplateRefName()
		}

		this.templateSlotGetter = this.slot.prepareAsTemplateSlot(null)
	}

	override outputInit() {
		return this.slot.createVariableAssignment(this.slotVariableName, this.templateSlotGetter())
	}

	override outputUpdate() {
		let f = transformContext.factory
		let promise = this.template.values.outputValue(
			null,
			this.promiseIndex !== null ? [this.promiseIndex] : null,
			this.tree,
			TemplatePartType.FlowControl,
			{asLazyCallback: this.asLazyCallback}
		).joint

		let args = [promise]
		if (this.templateName) {
			Modifier.addImport('CompiledTemplateResult', 'lupos.html')
			
			args.push(f.createNewExpression(f.createIdentifier('CompiledTemplateResult'), undefined, [
				this.outputMakerNode(this.templateName),
				this.tree.createValuesIdentifier(),
				this.tree.createContextIdentifier(),
			]))
		}

		let update = f.createCallExpression(
			f.createPropertyAccessExpression(f.createIdentifier(this.slotVariableName), 'updateAwait'),
			undefined,
			args
		)

		if (!this.latest) {
			return update
		}

		return f.createIfStatement(
			this.slot.outputLatestComparison([this.latest], [promise]),
			f.createBlock([
				f.createExpressionStatement(update),
				...this.slot.outputLatestAssignments([this.latest], [promise]),
			], true)
		)
	}
}
