import ts from 'typescript'
import {Modifier} from '../../core'
import {getControlValueIndex, getPaintCacheIndex, HTMLNode, HTMLNodeType} from '../../lupos-ts-module'
import {PaintUpdateEmitter} from './update'
import {emitConditional, emitKeyed, updateBlock, emitLoop, emitAwaitContent} from './control'
import {emitElement, emitContentNode} from './node'
import {emitOutlet} from './projection'


/** Walk one literal, creating independent makers for retained fragments. */
export class PaintTemplateEmitter extends PaintUpdateEmitter {

	/** Read the original tree before any tracking replacements have been applied. */
	parse() {
		this.children(this.root, null)
	}

	/** Group adjacent alternatives before emitting their lazy expressions. */
	children(node: HTMLNode, parent: ts.Identifier | null, children = node.children) {
		for (let i = 0; i < children.length; i++) {
			let child = children[i]
			if (child.tagName === 'lu:if') {
				let branches = [child]
				while (children[i + 1]?.tagName === 'lu:elseif') {
					branches.push(children[++i])
				}
				if (children[i + 1]?.tagName === 'lu:else') {
					branches.push(children[++i])
				}

				emitConditional(this, branches, parent)
			}
			else if (child.tagName === 'lu:switch') {
				let selector = getControlValueIndex(child)
				let cases = child.children.filter(item => item.tagName === 'lu:case' || item.tagName === 'lu:default')
				if (selector !== null) {
					emitConditional(this, cases, parent, child, selector)
				}
			}
			else if (child.tagName === 'lu:keyed') {
				emitKeyed(this, child, parent)
			}
			else if (child.tagName === 'lu:cache') {
				let index = getPaintCacheIndex(child)
				if (index !== null) {
					let slot = this.contentSlot(parent)
					updateBlock(this, 'CacheBlock', slot, [this.input(index)])
				}
			}
			else if (child.tagName === 'lu:await') {
				emitAwaitContent(this, child, parent)
			}
			else if (child.tagName === 'lu:for') {
				emitLoop(this, child, parent)
			}
			else if (child.tagName === 'slot') {
				emitOutlet(this, child, parent)
			}
			else if (child.type === HTMLNodeType.Tag) {
				emitElement(this, child, parent)
			}
			else if (child.type === HTMLNodeType.Text) {
				emitContentNode(this, child, parent)
			}
		}
	}

	/** Nested makers share lexical values and source mappings with the outer literal. */
	nested() {
		return new PaintTemplateEmitter(
			'paint', this.node, this.content, this.root, this.valueNodes,
			this.positionMapper, this.scopeTree, this.helper
		)
	}

	/** Compile an independently retained sequence of children. */
	fragment(node: HTMLNode) {
		let emitter = this.nested()
		emitter.children(node, null)
		return emitter
	}

	/** Place a stable boundary in a group or contribute a variable-length root fragment. */
	contentSlot(parent: ts.Identifier | null, kind: string | null = null) {
		let marker = this.construct('PaintComment')
		let args: ts.Expression[] = parent ? [parent, marker] : []

		if (kind) {
			Modifier.addImport('SlotContentType', 'lupos')
			if (!parent) {
				args.push(this.f.createNull(), this.f.createNull())
			}
			args.push(this.f.createPropertyAccessExpression(this.f.createIdentifier('SlotContentType'), kind))
		}

		let slot = this.construct('PaintTemplateSlot', args)
		this.addPart(slot, slot)

		if (!parent) {
			this.roots.push(slot)
		}

		this.append(parent, marker)
		return slot
	}
}
