import type ts from 'typescript'
import {foldHTMLPart} from './static-html'
import {DeclarationScope, transformContext, transformSession} from '../../core'
import {PartPositionType} from '../../enums'
import {HTMLNodeHelper, HTMLNodeReferences} from '../html-syntax'
import {HTMLNode, HTMLNodeType, HTMLRoot, TemplatePartParser, TemplatePart, TemplatePartType, TemplateSlotPlaceholder} from '../../lupos-ts-module'
import {SlotParserBase, DynamicComponentSlotParser, FlowControlSlotParser, PropertySlotParser, BindingSlotParser, EventSlotParser, AttributeSlotParser, TextSlotParser, ContentSlotParser, ComponentSlotParser, SlotOutletParser} from './slots'
import {TemplateParser} from './template'
import {TreeOutputHandler} from './tree-output'
import {VariableNames} from './variable-names'


type SlotParserConstructor = new (part: TemplatePart, tree: TreeParser) => SlotParserBase

/** Slot parser selected for each compilable template part type. */
const SLOT_PARSER_BY_PART_TYPE: Partial<Record<TemplatePartType, SlotParserConstructor>> = {
	[TemplatePartType.SlotTag]: SlotOutletParser,
	[TemplatePartType.Component]: ComponentSlotParser,
	[TemplatePartType.DynamicComponent]: DynamicComponentSlotParser,
	[TemplatePartType.FlowControl]: FlowControlSlotParser,
	[TemplatePartType.Property]: PropertySlotParser,
	[TemplatePartType.Binding]: BindingSlotParser,
	[TemplatePartType.Event]: EventSlotParser,
	[TemplatePartType.SlottedAttribute]: AttributeSlotParser,
	[TemplatePartType.QueryAttribute]: AttributeSlotParser,
	[TemplatePartType.SlottedText]: TextSlotParser,
	[TemplatePartType.Content]: ContentSlotParser,
}


/** Parts can be connected or disconnected. */
export interface Part {
	type: PartType
	name: string
	position: PartPositionType
	node: HTMLNode

	/** Parts supplied to a component, in their original template order. */
	children?: Part[]
}

/** 
 * Type of part.
 * `Binding` and `Block` must in the preceding of `Component`.
 */
export enum PartType {
	Binding,
	Component,
	Delegator,
	Slot,
	Block,
	Projection,
}


/** 
 * One template may be separated to several trees,
 * all trees share an unique value list.
 * This parser parses one tree.
 */
export class TreeParser {

	readonly template: TemplateParser
	readonly root: HTMLRoot
	readonly parent: TreeParser | null
	readonly fromNode: HTMLNode | null
	
	readonly index: number
	readonly references: HTMLNodeReferences

	private wrappedBySVG: boolean = false
	private wrappedByTemplate: boolean = false
	private inSVG: boolean = false
	private outputHandler: TreeOutputHandler
	private slotParsers: SlotParserBase[] = []

	/** One lifecycle binding per element, independent of the runtime event strategy. */
	readonly eventGroups = new Map<HTMLNode, {name: string, slots: EventSlotParser[]}>()

	private declarations: ts.VariableDeclaration[] = []
	private valuesReferenced: boolean = false
	private contextReferenced: boolean = false

	/** All parts included. */
	private parts: Part[] = []

	/** Node referenced component name. */
	private refedComponentMap: Map<HTMLNode, string> = new Map()

	private determined: boolean = false

	constructor(
		template: TemplateParser,
		root: HTMLRoot,
		parent: TreeParser | null,
		fromNode: HTMLNode | null
	) {
		this.template = template
		this.root = root
		this.parent = parent
		this.fromNode = fromNode
		this.index = VariableNames.getUniqueIndex('tree-index')

		this.initWrapping()
		this.references = new HTMLNodeReferences(this.root, this.wrappedBySVG || this.wrappedByTemplate)
		this.outputHandler = new TreeOutputHandler(this, this.index, this.wrappedBySVG, this.wrappedByTemplate)
	}

	private initWrapping() {
		let fallback = this.parent ? this.parent.inSVG : this.template.tagName === 'svg'
		let inSVG = this.fromNode ? HTMLNodeHelper.isChildrenInSVG(this.fromNode, fallback) : fallback

		if (inSVG && (this.root.children.length !== 1 || this.root.firstChild?.tagName !== 'svg')) {
			this.root.wrapChildrenWith('svg')
			this.wrappedBySVG = true
		}

		this.inSVG = inSVG
		this.wrappedByTemplate = this.root.firstChild?.tagName === 'template'
	}

	/** Parse after initialized all the things. */
	parse() {
		let partParser = new TemplatePartParser(
			this.root,
			this.template.values.valueNodes,
			true,
			this.onTemplatePart.bind(this),
			transformContext.helper,
			transformSession.nextMarkerId
		)
		partParser.parse()

		// Must after nodes parsed.
		// Nodes will be adjusted when parsing.
		// If insert nodes earlier, may affect
		// this step, especially text parsing.
		this.prepareSlotPositionNode()
	}

	/** 
	 * Note `node` may not in tree when adding the slot.
	 * It returns a callback to do more init after all children initialized.
	 */
	private onTemplatePart(part: TemplatePart) {
		this.template.diagnosePart(part)

		if (!this.inSVG && foldHTMLPart(part, this.template.values.valueNodes)) {
			return undefined
		}

		let Parser = SLOT_PARSER_BY_PART_TYPE[part.type]
		if (!Parser) {
			return undefined
		}

		let parser = new Parser(part, this)
		let previous = this.slotParsers.at(-1)
		if (parser instanceof PropertySlotParser && previous instanceof PropertySlotParser && previous.appendProperty(parser)) {
			return undefined
		}

		parser.preInit()

		this.slotParsers.push(parser)
		this.references.needRef(part.node)

		let start = this.parts.length
		
		return () => {
			parser.postInit()

			if (parser instanceof ComponentSlotParser || parser instanceof DynamicComponentSlotParser) {
				let name = parser instanceof ComponentSlotParser
					? this.refedComponentMap.get(part.node)!
					: parser.blockVariableName

				this.groupProjectionParts(part.node, name, start)
			}
		}
	}

	/** Leave the host's own bindings in place and group only its descendants. */
	private groupProjectionParts(node: HTMLNode, name: string, start: number) {
		while (this.parts[start]?.node === node) {
			start++
		}

		if (start < this.parts.length) {
			this.parts.push({
				type: PartType.Projection,
				name,
				node,
				position: PartPositionType.Normal,
				children: this.parts.splice(start),
			})
		}
	}

	/** Prepare node for `new SlotPosition(...)` to indicate the start inner position of template. */
	private prepareSlotPositionNode() {
		let container: HTMLNode = this.root
		let firstNode: HTMLNode | null = container.firstChild!

		// Being wrapped.
		if (this.wrappedBySVG || this.wrappedByTemplate) {
			container = container.firstChild!
			firstNode = firstNode.firstChild!
		}

		// Skip all sibling nodes that will be removed.
		// Reset to null if still not stable.
		if (firstNode) {
			firstNode = HTMLNodeHelper.getNextStableNode(firstNode, this.template.values.valueNodes)
		}

		// Insert a comment at start as start inner position.
		// No need to generate finger print for it because will not add more contents before.
		if (!firstNode && container.children.length > 0) {
			firstNode = new HTMLNode(HTMLNodeType.Comment, -1, -1)
			container.prepend(firstNode)
		}

		// Make it to be referenced.
		this.references.needRef(firstNode ?? container)
	}

	/** 
	 * Separate children of a node to an independent tree,
	 * which share an unique value list.
	 * */
	separateChildrenAsSubTree(node: HTMLNode): TreeParser {
		let root = HTMLRoot.fromSeparatingChildren(node)
		let tree = this.template.addTreeParser(root, this, node)
		tree.parse()

		return tree
	}
	

	/** Return variable name to reference current template maker, like `$template_0`. */
	makeTemplateRefName(): string {
		return VariableNames.buildName(VariableNames.TEMPLATE, this.index)
	}

	/** `$slot_0` */
	makeUniqueSlotName(): string {
		let name = VariableNames.getDoublyUniqueName(VariableNames.SLOT, this)
		return name
	}

	/** `$binding_0` */
	makeUniqueBindingName(): string {

		// Only partial binding classes are parts.
		let name = VariableNames.getDoublyUniqueName(VariableNames.BINDING, this)
		return name
	}

	/** `$delegator_0` */
	makeUniqueDelegatorName(): string {
		let name = VariableNames.getDoublyUniqueName(VariableNames.DELEGATOR, this)
		return name
	}

	/** `$block_0` */
	makeUniqueBlockName(): string {
		let name = VariableNames.getDoublyUniqueName(VariableNames.BLOCK, this)
		return name
	}

	/** Initialize every comparison so even an initial undefined triggers the first write. */
	makeUniqueLatestName(): string {
		let name = VariableNames.getDoublyUniqueName(VariableNames.LATEST, this)
		this.declareVariable(name, transformContext.factory.createIdentifier('NaN'))
		return name
	}

	/** Reference `$values` and remember that the update parameter is required. */
	createValuesIdentifier() {
		this.valuesReferenced = true
		return transformContext.factory.createIdentifier(VariableNames.VALUES)
	}

	/** Reference `$context` and remember that the template parameter is required. */
	createContextIdentifier() {
		this.contextReferenced = true
		return transformContext.factory.createIdentifier(VariableNames.CONTEXT)
	}

	/** Whether generated output references `$values`. */
	usesValues(): boolean {
		return this.valuesReferenced
	}

	/** Whether generated output references `$context`. */
	usesContext(): boolean {
		return this.contextReferenced
	}

	/** Add a variable name to `parts`. */
	addPart(name: string, node: HTMLNode, type: PartType) {
		let position = this.getPartPositionType(node)

		this.parts.push({
			type,
			name,
			position,
			node,
		})
	}

	/** Whether be the direct child of template content. */
	private getPartPositionType(node: HTMLNode): PartPositionType {
		let parent = node.parent!

		if (this.wrappedByTemplate && parent === this.root) {
			return PartPositionType.ContextNode
		}
		else if (this.wrappedByTemplate || this.wrappedBySVG) {
			if (parent.parent === this.root) {
				return PartPositionType.DirectNode
			}
			else {
				return PartPositionType.Normal
			}
		}
		else {
			if (parent === this.root) {
				return PartPositionType.DirectNode
			}
			else {
				return PartPositionType.Normal
			}
		}
	}

	/** Declare a maker-local variable before node and binding initialization. */
	declareVariable(name: string, initializer?: ts.Expression) {
		this.declarations.push(transformContext.factory.createVariableDeclaration(name, undefined, undefined, initializer))
	}

	/** 
	 * Reference component of a node and get it's unique variable name.
	 * Must call it in `init` method.
	 */
	refAsComponent(node: HTMLNode): string {
		if (this.determined) {
			throw new Error(`References have been determined!`)
		}

		if (this.refedComponentMap.has(node)) {
			return this.refedComponentMap.get(node)!
		}

		let comName = VariableNames.getDoublyUniqueName(VariableNames.COM, this)
		this.refedComponentMap.set(node, comName)

		// For dynamic component, uses a slot to reference component as part.
		if (!TemplateSlotPlaceholder.isDynamicComponent(node.tagName!)) {
			this.addPart(comName, node, PartType.Component)
		}

		return comName
	}

	/** Get component name of a refed component by it's node. */
	getRefedComponentName(node: HTMLNode): string | undefined {
		if (!this.determined) {
			throw new Error(`References have not been determined!`)
		}

		return this.refedComponentMap.get(node)
	}

	/** 
	 * Prepare to output whole tree as expressions,
	 * Return a callback, call which will finally interpolate to source file.
	 */
	prepareToOutput(scope: DeclarationScope): () => void {
		this.determined = true
		this.references.determine()

		return this.outputHandler.prepareToOutput(
			this.slotParsers,
			this.declarations,
			this.parts,
			scope
		)
	}
}
