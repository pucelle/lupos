import ts from 'typescript'
import {HTMLNode, TemplatePart, TemplatePartType, TemplateSlotPlaceholder} from '../../lupos-ts-module'
import {foldLiteral, isStaticLiteral} from '../expression'


/** Attributes that have no resource loading, scripting or form state side effects. */
const STATIC_ATTRIBUTE = /^(?:title|id|role|lang|dir|hidden|inert|tabindex|(?:aria|data)-[a-z0-9_-]+)$/


/** Absorb closed, non-structural substitutions into the markup cloned by HTMLMaker. */
export function foldHTMLPart(part: TemplatePart, nodes: ts.Expression[]): boolean {
	let {node, attr, type, valueIndices, strings} = part
	let text = type === TemplatePartType.SlottedText
	let query = type === TemplatePartType.QueryAttribute
	if (!valueIndices || !(text || query || type === TemplatePartType.SlottedAttribute)) {
		return false
	}

	let parent = text ? node.parent : node
	if (!parent || !isOrdinaryHTML(parent)) {
		return false
	}

	let values = valueIndices.map(item => literalValue(nodes[item.index]))
	if (values.includes(undefined)) {
		return false
	}

	let value = strings ? strings.map((item, i) => item.text + (i < values.length ? String(values[i]) : '')).join('') : values[0]
	if (String(value).includes('\0') || String(value).includes('\r')) {
		return false
	}

	if (text) {
		// Keep a text anchor for empty strings and avoid leading-newline normalization.
		if (value === null || !String(value) || !String(value).trim()) {
			return false
		}
		node.text = escapeMarkup(String(value))
	}
	else {
		let name = part.mainName!
		if (!attr || !STATIC_ATTRIBUTE.test(name)
			|| node.attrs?.some(other => other !== attr && other.name.replace(/^[?.]/, '').toLowerCase() === name)) {
			return false
		}

		if (query ? !!value : value !== null) {
			attr.removed = false
			attr.name = name
			attr.quoted = true
			attr.value = query ? '' : escapeMarkup(String(value))
		}
	}

	return true
}


/** Avoid raw text, foreign namespaces, custom elements and table foster parenting. */
function isOrdinaryHTML(node: HTMLNode) {
	if (!node.tagName || TemplateSlotPlaceholder.isComponent(node.tagName) || node.tagName === 'template') {
		return false
	}

	for (let current: HTMLNode | null = node; current; current = current.parent) {
		let name = current.tagName
		if (name && (name.includes('-') || /^(?:svg|math|textarea|title|script|style|noscript|xmp|iframe|noembed|plaintext|listing|pre|table|thead|tbody|tfoot|tr|colgroup)$/.test(name))) {
			return false
		}
	}

	return true
}


/** Only evaluate plain primitives with a fully known string representation. */
function literalValue(node: ts.Expression) {
	if (!isStaticLiteral(node)) {
		return undefined
	}

	node = foldLiteral(node)
	if (ts.isStringLiteralLike(node)) {
		return node.text
	}
	else if (ts.isNumericLiteral(node)) {
		return Number(node.text)
	}
	else if (node.kind === ts.SyntaxKind.NullKeyword) {
		return null
	}
	else if (node.kind === ts.SyntaxKind.TrueKeyword || node.kind === ts.SyntaxKind.FalseKeyword) {
		return node.kind === ts.SyntaxKind.TrueKeyword
	}

	return undefined
}


/** Preserve literal characters through both attribute serialization and the HTML parser. */
function escapeMarkup(value: string) {
	return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;').replaceAll('\\', '&#92;')
}
