const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')
const {repositoryRoot, compile} = require('./compiler-test-helpers.cjs')


/** Build an isolated package using the same compiler as the transformer fixtures. */
function build(dir, name, files, options = {}) {
	fs.mkdirSync(path.join(dir, 'src'), {recursive: true})
	fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({name}))
	fs.writeFileSync(path.join(dir, 'tsconfig.json'), JSON.stringify({
		compilerOptions: {
			module: 'ESNext',
			moduleResolution: 'Bundler',
			target: 'ES2024',
			strict: true,
			skipLibCheck: true,
			declaration: true,
			removeComments: true,
			rootDir: 'src',
			outDir: 'out',
			...options,
		},
		include: ['src/**/*.ts'],
	}))

	for (let [file, source] of Object.entries(files)) {
		fs.writeFileSync(path.join(dir, 'src', file), source)
	}

	let result = compile(dir, ['-e'])
	assert.equal(result.status, 0, result.output)
	return file => fs.readFileSync(path.join(dir, 'out', file), 'utf8')
}


/** Read hashes in host order, including repeated uses of the same constructor. */
function hostHashes(js) {
	return Array.from(js.replaceAll('\\"', '"').matchAll(/ com="([^"]*)"/g), match => match[1])
}


test('component hashes survive checkout changes, declaration-only builds and downstream imports', t => {
	let root = fs.mkdtempSync(path.join(repositoryRoot, '.compiler-hydration-'))
	t.after(() => fs.rmSync(root, {recursive: true, force: true}))

	let source = [
		"import {Component} from 'lupos.html'",
		'export class Card extends Component {}',
		'export default class Panel extends Component {}',
	].join('\n')

	let read = build(path.join(root, 'library'), 'cards', {
		'card.ts': source,
		'unknown.d.ts': [
			"import {Card} from './card'",
			'export class Unknown extends Card {}',
		].join('\n'),
		'selected.ts': [
			"import {html} from 'lupos.html'",
			"import {Card} from './card'",
			"import {Unknown} from './unknown'",
			'let Selected = Card',
			'export function view() { return html`<Selected /><Unknown />` }',
		].join('\n'),
		'view.ts': [
			"import {html} from 'lupos.html'",
			"import Panel, {Card as Tile} from './card'",
			'const Alias = Tile',
			'export function view() { return html`<Panel /><Alias /><Tile />` }',
		].join('\n'),
	})
	let hashes = Array.from(read('card.js').matchAll(/static HydrationHash = "([\w-]{4})"/g), match => match[1])
	assert.equal(hashes.length, 2)
	let [card, panel] = hashes
	assert.notEqual(card, panel)

	let view = read('view.js')
	assert.match(view, /import Panel/)
	assert.deepEqual(hostHashes(view), [panel, card, card])
	assert.doesNotMatch(view, /matchDynamicComponent|\.make\(\$hydrates,/)

	// Neither a mutable binding nor a subclass without its own metadata can reuse Card's hash.
	let selected = read('selected.js')
	assert.deepEqual(hostHashes(selected), [])
	assert.match(selected, /matchDynamicComponent\(\$node_0, Selected, null\)/)
	assert.match(selected, /matchDynamicComponent\(\$node_1, Unknown, null\)/)

	let declarations = build(path.join(root, 'published'), 'cards', {
		'card.ts': source.replaceAll('\n', '\r\n'),
	}, {emitDeclarationOnly: true})
	assert.equal(declarations('card.d.ts'), read('card.d.ts'))
	assert.ok(declarations('card.d.ts').includes('HydrationHash: "' + card + '"'))

	let consumer = build(path.join(root, 'consumer'), 'app', {
		'card.ts': [
			"import {html} from 'lupos.html'",
			"import {Card as Parent} from '../../published/out/card'",
			'export class Card extends Parent {}',
			'export function view() { return html`<Parent /><Card />` }',
		].join('\n'),
	})

	let js = consumer('card.js')
	let child = js.match(/static HydrationHash = "([\w-]{4})"/)?.[1]
	assert.ok(child)
	assert.notEqual(child, card)
	assert.deepEqual(hostHashes(js), [card, child])
	assert.doesNotMatch(js, /matchDynamicComponent|\.make\(\$hydrates,/)
})
