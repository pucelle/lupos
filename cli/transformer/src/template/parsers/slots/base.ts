import {canReuseValue} from '../../expression'
import ts from 'typescript'
import {HTMLAttribute, HTMLNode, HTMLNodeType, TemplatePart, TemplatePartType, TemplateSlotPlaceholder} from '../../../lupos-ts-module'
import {PartType, TreeParser} from '../tree'
import {Modifier, DeclarationScopeTree, Packer, Hashing, HashKey, transformContext, transformSession} from '../../../core'
import {TemplateParser} from '../template'
import {SlotPositionType} from '../../../enums'
import {HTMLNodeHelper, PrecedingPositionStability} from '../../html-syntax'
import {VariableNames} from '../variable-names'


export abstract class SlotParserBase {

	/** Slot part type. */
	readonly type: TemplatePartType

	/** 
	 * Attribute name after removed prefix and modifiers,
	 * be `null` for dynamic binding `<tag ${...}>`.
	 */
	readonly name: string | null = null

	/** Attribute name prefix, like `?`, `@`, `.`, `:`,  `?:`. */
	readonly prefix: string | null = null

	/** Modifiers. */
	readonly modifiers: string[] | null = []

	/** String parts of template slot. */
	readonly strings: string[] | null

	/** 
	 * Value index in the whole template.
	 * Is `null` if slot is a fixed slot defined like `???="..."`.
	 */
	readonly valueIndices: number[] | null

	/** Index of the node the slot placed at within the document fragment. */
	readonly node: HTMLNode

	readonly attr: HTMLAttribute | null

	/** Tree parser current slot belonged to. */
	readonly tree: TreeParser

	/** Template parser current slot belonged to. */
	readonly template: TemplateParser

	/** Whether output update content as a lazy callback. */
	asLazyCallback: boolean = false

	/** Whether slot attach to an dynamic component. */
	protected readonly onDynamicComponent: boolean

	/** Has any custom value outputted. */
	private customValueOutputted: boolean = false

	constructor(slot: TemplatePart, treeParser: TreeParser) {
		let {type, namePrefix, mainName, modifiers, strings, valueIndices, node, attr} = slot

		this.type = type
		this.prefix = namePrefix
		this.name = mainName
		this.modifiers = modifiers
		this.strings = strings ? strings.map(s => s.text) : null
		this.valueIndices = valueIndices ? valueIndices.map(s => s.index) : null
		this.node = node
		this.attr = attr
		this.tree = treeParser
		this.template = treeParser.template
		this.onDynamicComponent = !!(this.node.tagName && TemplateSlotPlaceholder.isCompleteSlotIndex(this.node.tagName))
	}

	/** Returns whether have value indices exist. */
	hasValueIndex(): boolean {
		return this.valueIndices !== null
	}

	/** Returns whether have strings exist. */
	hasString(): boolean {
		return this.strings !== null
	}

	/** Returns whether all current values can't transfer to outer scope. */
	isAnyValueCantTransfer(): boolean {
		return !this.isAllValuesCanTransfer()
	}

	/** Returns whether any of current values can transfer to outer scope. */
	isAllValuesCanTransfer(): boolean {
		return this.valueIndices !== null
			&& this.valueIndices.every(index => this.template.values.isTransferableAt(index, {asLazyCallback: this.asLazyCallback}))
	}

	/** Returns whether any values initialize a closure/function. */
	isAnyValueInitializedClosure(): boolean {
		return this.valueIndices !== null
			&& this.valueIndices.some(index => {
				let node = this.template.values.valueNodes[index]
				return transformContext.helper.findInward(node, n => transformContext.helper.isFunctionLike(n))
			})
	}

	/** Returns whether current value has been outputted as non-transferred. */
	shouldUpdateDynamically(): boolean {
		return this.valueIndices !== null
			&& this.valueIndices.some(index => this.template.values.isNonTransferredOutputtedAt(index))
			|| this.customValueOutputted
	}

	/** 
	 * Get first of raw value nodes,
	 * can only use returned node to identify type, cant output.
	 */
	getFirstRawValueNode(): ts.Expression | undefined {
		return this.valueIndices ? this.template.values.valueNodeAt(this.valueIndices[0]) : undefined
	}

	/** 
	 * Make a unique slot name `$slot_0`.
	 * Otherwise will add the slot name to `parts`.
	 */
	makeSlotName(): string {
		let name = this.tree.makeUniqueSlotName()
		this.tree.addPart(name, this.node, PartType.Slot)

		return name
	}	

	/** Get a group of latest names. */
	makeGroupOfLatestNames(): (string | null)[] | null {
		if (!this.valueIndices) {
			return null
		}

		if (this.valueIndices.some(index => this.template.values.isAlwaysChangeableAt(index))) {
			return null
		}

		let hashes: Set<HashKey> = new Set()

		let names = this.valueIndices.map(valueIndex => {
			if (this.template.values.isTransferableAt(valueIndex, {asLazyCallback: this.asLazyCallback})) {
				return null
			}

			let hash = Hashing.hashNode(this.template.values.valueNodeAt(valueIndex)).key
			if (hashes.has(hash) && canReuseValue(this.template.values.valueNodeAt(valueIndex))) {
				return null
			}

			hashes.add(hash)

			return this.tree.makeUniqueLatestName()
		})

		return names
	}

	/** Get a group of latest names by an expression list. */
	makeCustomGroupOfLatestNames(exps: ts.Expression[]): (string | null)[] | null {
		if (exps.some(exp => this.template.values.isAlwaysChangeable(exp))) {
			return null
		}

		let hashes: Set<HashKey> = new Set()

		let names = exps.map((exp) => {
			if (DeclarationScopeTree.testTransferable(exp, {asLazyCallback: this.asLazyCallback})) {
				return null
			}

			let hash = Hashing.hashNode(exp).key
			if (hashes.has(hash) && canReuseValue(exp)) {
				return null
			}

			hashes.add(hash)

			return this.tree.makeUniqueLatestName()
		})

		return names
	}

	/** Get whether node has been referenced. */
	protected hasNodeRefed(): boolean {
		return this.tree.references.hasNeededRef(this.node)
	}

	/** Will later reference node as a variable. */
	protected refNode() {
		this.tree.references.needRef(this.node)
	}

	/** Get node variable name. */
	getRefedNodeName(): string {
		return this.tree.references.getRefedName(this.node)
	}

	/** 
	 * Reference as a component.
	 * Can only use it in `init`.
	 */
	protected refAsComponent() {
		this.tree.refAsComponent(this.node)
	}

	/**
	 * Get referenced component name.
	 * Exist if have referenced in `init` using `refAsComponent()`.
	 * Can only use it in `outputInit` or `outputUpdate`.
	 */
	protected getRefedComponentName(): string | undefined {
		return this.tree.getRefedComponentName(this.node)
	}

	/** Create a variable assignment, either declare variable, or pre-declare and assign.  */
	createVariableAssignment(name: string, exp: ts.Expression, preDeclare = this.onDynamicComponent): ts.Expression | ts.Statement {
		if (preDeclare) {
			this.tree.declareVariable(name)
			
			return transformContext.factory.createBinaryExpression(
				transformContext.factory.createIdentifier(name),
				transformContext.factory.createToken(ts.SyntaxKind.EqualsToken),
				exp
			) 
		}
		else {
			return transformContext.factory.createVariableStatement(
				undefined,
				transformContext.factory.createVariableDeclarationList(
					[transformContext.factory.createVariableDeclaration(
						transformContext.factory.createIdentifier(name),
						undefined,
						undefined,
						exp
					)],
					ts.NodeFlags.Let
				)
			)
		}
	}

	/** 
	 * Get value node, either `$values[0]`, or `"..."`.
	 * Can only use it when outputting update.
	 */
	outputValue(): {
		joint: ts.Expression,
		valueNodes: ts.Expression[],
	} {
		return this.template.values.outputValue(
			this.strings,
			this.valueIndices,
			this.tree,
			this.type,
			{asLazyCallback: this.asLazyCallback}
		)
	}

	/** 
	 * Add a node, normally not a raw node as custom value to value list,
	 * and return reference of this value.
	 */
	outputCustomValue(node: ts.Expression) {
		this.customValueOutputted = true
		return this.template.values.outputCustomValue(node, this.tree)
	}

	/** `$latest_0 !== $values[0], ...` */
	outputLatestComparison(latestVariableNames: (string | null)[], valueNodes: ts.Expression[]):  ts.Expression {
		let exps: ts.Expression[] = []

		for (let i = 0; i < latestVariableNames.length; i++) {
			let name = latestVariableNames[i]
			let valueNode = valueNodes[i]

			if (!name) {
				continue
			}

			exps.push(transformContext.factory.createBinaryExpression(
				transformContext.factory.createIdentifier(name),
				transformContext.factory.createToken(ts.SyntaxKind.ExclamationEqualsEqualsToken),
				valueNode
			))
		}

		return Packer.bundleBinaryExpressions(exps, ts.SyntaxKind.BarBarToken)
	}

	/** `$latest_0 = $values[0], ...` */
	outputLatestAssignments(latestVariableNames: (string | null)[], valueNodes: ts.Expression[]):  ts.Statement[] {
		let exps: ts.Expression[] = []

		for (let i = 0; i < latestVariableNames.length; i++) {
			let name = latestVariableNames[i]
			let valueNode = valueNodes[i]

			if (!name) {
				continue
			}

			exps.push(transformContext.factory.createBinaryExpression(
				transformContext.factory.createIdentifier(name),
				transformContext.factory.createToken(ts.SyntaxKind.EqualsToken),
				valueNode
			))
		}

		return Packer.toStatements(exps)
	}

	/** 
	 * Prepare current node to make a template slot.
	 * Return a callback to get `new TemplateSlot(...)`.
	 */
	prepareAsTemplateSlot(slotContentType: number | null): () => ts.Expression {
		Modifier.addImport('TemplateSlot', 'lupos.html')
		Modifier.addImport('SlotPosition', 'lupos.html')

		let parameterGetter = this.prepareTemplateSlotParametersGetter()

		return () => {
			let {nodeName, fingerPrintId, position} = parameterGetter()

			// new TemplateSlot(
			//   new SlotPosition(SlotPositionType.Before / AfterContent, $context),
			//   SlotContentType.xxx | null,
			//   hydrateNodes
			// )

			// Can omit if `fingerPrintId` is not exist.
			let slotContentTypeParams = slotContentType !== null
				? [transformContext.factory.createNumericLiteral(slotContentType)]
				: fingerPrintId
				? [transformContext.factory.createNull()]
				: []

			let hydrateNodesParams: ts.Expression[] = fingerPrintId
				? [
					transformContext.factory.createCallExpression(
						transformContext.factory.createPropertyAccessExpression(
							transformContext.factory.createIdentifier(VariableNames.LOCATOR),
							transformContext.factory.createIdentifier('getNodes')
						),
						undefined,
						[transformContext.factory.createStringLiteral(fingerPrintId)]
					)
				]
				: []

			return transformContext.factory.createNewExpression(
				transformContext.factory.createIdentifier('TemplateSlot'),
				undefined,
				[
					transformContext.factory.createNewExpression(
						transformContext.factory.createIdentifier('SlotPosition'),
						undefined,
						[
							transformContext.factory.createNumericLiteral(position),
							transformContext.factory.createIdentifier(nodeName)
						]
					),
					...slotContentTypeParams,
					...hydrateNodesParams
				]
			)
		}
	}

	/** 
	 * Return a callback to get node name and position parameters for outputting template slot.
	 * It's a getter because html node tree may be modified before outputting.
	 */
	protected prepareTemplateSlotParametersGetter() {
		let position = SlotPositionType.Before
		let nextNode = this.node.nextSibling
		let useNode: HTMLNode

		// Use next node to locate if it's stable,
		// and remove current node to reduce HTML output.
		if (nextNode
			&& !this.node.markerId
			&& HTMLNodeHelper.getPrecedingPositionStability(nextNode, this.template.values.valueNodes)
				=== PrecedingPositionStability.Stable
			&& HTMLNodeHelper.canSafelyRemoveNode(this.node)
		) {
			this.node.remove()
			useNode = nextNode
			HTMLNodeHelper.willInsertContentsBefore(nextNode)
		}

		// Use current node to locate.
		// `<lu:xxx>` excluded `<lu:portal>` will be replaced and outputted as comments.
		else {
			useNode = this.node
		}

		this.tree.references.needRef(useNode)

		return () => {
			let nodeName = this.tree.references.getRefedName(useNode)

			return {
				nodeName,
				fingerPrintId: useNode.markerId,
				position,
			}
		}
	}

	/** 
	 * Prepare nodes for `SlotRange`, and return a getter,
	 * call which will get slot range node.
	 */
	protected prepareNodesSlotRangeNodes(): (() => ts.Expression[]) | null {
		if (this.node.children.length === 0) {
			return null
		}

		let firstChild = this.node.firstChild!
		let lastChild = this.node.lastChild!

		// Will always have marker id, so can locate rest nodes from hydration.
		let comment = new HTMLNode(HTMLNodeType.Comment, -1, -1)
		comment.markerId = transformSession.nextMarkerId()

		firstChild.before(comment)
		firstChild = comment

		// Find previous stable, it always exists.
		lastChild = HTMLNodeHelper.getPreviousStableNode(lastChild)!

		this.tree.references.needRef(firstChild)
		this.tree.references.needRef(lastChild)

		return () => {
			let firstChildName = this.tree.references.getRefedName(firstChild)
			let lastChildName = this.tree.references.getRefedName(lastChild)

			return [
				transformContext.factory.createIdentifier(firstChildName),
				transformContext.factory.createIdentifier(lastChildName),
			]
		}
	}


	/** 
	 * Initialize and prepare.
	 * In `parent->child` order.
	 * You may modify nodes, like add or remove sibling nodes here.
	 */
	preInit() {}

	/** 
	 * Initialize and prepare after all children get initialized.
	 * All children and descendants have called `preInit` and `postInit`.
	 * In `child->parent` order.
	 * Child nodes become stable, you may visit them here.
	 */
	postInit() {}

	/** 
	 * Output initialize codes.
	 * Note it should not output variable declaration codes,
	 * which will be output by tree parser.
	 * 
	 * `nodeAttrInits` are all the attribute, binding applied to current node,
	 * it will be applied only for component or dynamic component slot.
	 */
	outputInit(_nodeAttrInits: ts.Statement[]): ts.Statement | ts.Expression | (ts.Statement| ts.Expression)[] {
		return []
	}

	/** Also output init codes, but output them later than all normal init codes. */
	outputMoreInit(): ts.Statement | ts.Expression | (ts.Statement| ts.Expression)[] {
		return []
	}

	/** Output update codes. */
	outputUpdate(): ts.Statement | ts.Expression | (ts.Statement| ts.Expression)[] {
		return []
	}
}
