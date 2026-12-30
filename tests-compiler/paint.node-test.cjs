const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')
const ts = require('typescript')
const {
	buildTypeScriptMirror, createLuposMirrorDiagnosticProvider, mapMirrorSpanToOriginal, mapOriginalPositionToMirror,
} = require('lupos/mirror-provider')
const {repositoryRoot, compile} = require('./compiler-test-helpers.cjs')


/** Small local contract so the compiler suite runs without a sibling paint checkout. */
const PAINT_TYPES = `
declare class CompiledTemplateResult<M> {readonly maker: M}
export class PaintTemplateMaker {private makerBrand}
export const PaintCompiledTemplateResult: typeof CompiledTemplateResult<PaintTemplateMaker>
export type PaintCompiledTemplateResult = CompiledTemplateResult<PaintTemplateMaker>
export {PaintCompiledTemplateResult as PaintTemplateResult}
export type PaintPrimitiveRenderResult = string | number | boolean | PaintElement | PaintCompiledTemplateResult | null | undefined | readonly PaintRenderResult[]
export type PaintRenderResult = PaintPrimitiveRenderResult | Promise<PaintPrimitiveRenderResult>
export function paint(strings: TemplateStringsArray, ...values: unknown[]): PaintCompiledTemplateResult
interface Contact {localPoint: {x: number}}
export class PaintElement {
	private brand
	height: number
	visible: boolean
	layout: {grow?: number}
	on(name: 'select', handler: (id: number) => void, receiver?: unknown): void
	on(name: 'slide:translate', handler: (e: Contact, moves: {x: number, y: number}) => void, receiver?: unknown): void
}
export class PaintGroup extends PaintElement {}
export class PaintComponent extends PaintGroup {}
export class PaintGraphic extends PaintElement {}
export class TextBlock extends PaintGraphic {}
export class Text extends TextBlock {text: string}
export class Path extends PaintGraphic {path: object}
export function fade(): (el: PaintElement) => void
export function pathGrow(): (el: Path) => void
export class PaintRefBinding {
	constructor(el: PaintElement, context: unknown)
}
export class PaintOnBinding {
	constructor(el: PaintElement, context: unknown, modifiers?: string[])
	update(name: 'select', handler: (id: number) => void): void
	update(name: 'hold:start', handler: (e: Contact) => void, options?: {becomeHoldAfterDuration?: number}): void
}
export class PaintPropsBinding<T extends PaintElement> {
	constructor(el: T, context: unknown)
	update(bag: Partial<Omit<T, 'locked' | 'on'>>): void
}
export class PaintTransitionBinding<E extends PaintElement> {
	constructor(el: E, context: unknown, modifiers?: string[])
	update(result: (el: E) => void): void
}
export class Rect extends PaintGraphic {width: number; readonly locked: boolean}
export class Row extends PaintComponent {gap: number}
`


/** Compile a real source module and inspect the emitted JavaScript or diagnostics. */
function compilePaint(lines, verify) {
	let dir = fs.mkdtempSync(path.join(repositoryRoot, '.compiler-paint-'))

	try {
		fs.writeFileSync(path.join(dir, 'tsconfig.json'), JSON.stringify({
			compilerOptions: {
				module: 'ESNext',
				moduleResolution: 'Bundler',
				target: 'ES2024',
				strict: true,
				noUnusedLocals: true,
				skipLibCheck: true,
				outDir: 'out',
				paths: {'lupos.paint': ['./paint.d.ts']},
			},
			include: ['src.ts'],
		}))

		fs.writeFileSync(path.join(dir, 'paint.d.ts'), PAINT_TYPES)
		fs.writeFileSync(path.join(dir, 'tile.ts'), "import {Rect} from 'lupos.paint'\nexport default class Tile extends Rect {}")
		fs.writeFileSync(path.join(dir, 'src.ts'), lines.join('\n'))

		let result = compile(dir, ['-e'])
		verify(result, () => fs.readFileSync(path.join(dir, 'out/src.js'), 'utf8'), dir)
	}
	finally {
		fs.rmSync(dir, {recursive: true, force: true})
	}
}


test('paint emits retained constructors, typed properties and nested content without a DOM', () => {
	compilePaint([
		"import {paint as draw, Rect as Bar, Row, Text} from 'lupos.paint'",
		"import Tile from './tile'",
		'export function view(value: number) {',
		' class Local extends Row {}',
		' return draw`<Local .gap=${4}><Tile /><Bar .width=${value} @select=${id => id.toFixed()} />',
		' ${value ? draw`<Text>Nested ${value}</Text>` : null}</>`',
		'}',
	], (result, read) => {
		assert.equal(result.status, 0, result.output)
		let js = read()
		assert.match(js, /Rect as Bar/)
		assert.match(js, /new Bar\(\)/)
		assert.match(js, /new Local\(\)/)
		assert.match(js, /import Tile from ["']\.\/tile\.js["']/)
		assert.match(js, /\.gap = 4/)
		assert.match(js, /new EventBinding\(\$context\)/)
		assert.match(js, /new PaintTemplateSlot/)
		assert.equal((js.match(/new PaintTemplateMaker/g) ?? []).length, 2)
		assert.doesNotMatch(js, /lupos\.html|document\.|draw`/)
	})
})


test('paint reports property, event, constructor and child errors at the original literal', () => {
	compilePaint([
		"import {paint, Rect, Row, Text} from 'lupos.paint'",
		'class MissingArgument extends Row { constructor(size: number) { super(); this.gap = size } }',
		'class NonPaint {}',
		'export const result = paint`',
		' <Rect .width=${"bad"} .locked=${false} .unknown=${1} @invalid=${() => 0} />',
		' <Row .layout=${{grow: "bad"}} @select=${id => id.toUpperCase()} />',
		' <Rect><Text>Invalid</Text></Rect>',
		' <Text .text="bad">Conflict</Text>',
		'<Text>${new Rect()}</Text>',
		' <Row @select />',
		' <MissingArgument /><NonPaint /><Unknown />',
		'`',
	], result => {
		assert.notEqual(result.status, 0)
		for (let pattern of [
			/TS2322/, /read-only property/, /unknown/, /invalid/, /toUpperCase/,
			/cannot contain children/, /either \.text/, /Expected 1 arguments/,
			/scalar value/, /single handler expression/, /does not satisfy/, /Cannot find name 'Unknown'/,
		]) {
			assert.match(result.output, pattern, result.output)
		}
	})
})


test('paint checks narrowed branches, loop scopes and caller-owned projection', () => {
	compilePaint([
		"import {paint, PaintComponent, Rect, Row, Text} from 'lupos.paint'",
		'declare const current: {width: number} | undefined',
		'declare const items: {id: number, width: number}[]',
		'declare const entries: [string, number][]',
		'class Panel extends PaintComponent {',
		' render() { return paint`<Row><slot><Text>fallback</Text></slot></Row>` }',
		'}',
		'export const view = paint`',
		' <Panel>',
		'  <lu:if ${current} cache><Rect .width=${current.width} /></lu:if>',
		'  <lu:elseif ${items.length}>',
		'   <lu:for ${row, index} of ${items} key="id">',
		'    <Rect .width=${row.width + index} />',
		'   </lu:for>',
		'  </lu:elseif>',
		'  <lu:else><Text>empty</Text></lu:else>',
		'  <lu:for ${entries} key=${pair => pair[0]}>${([name, size]) => paint`<Text>${name} ${size}</Text>`}</lu:for>',
		'  <lu:for ${[name, width]} of ${entries}><Text>${name} ${width}</Text></lu:for>',
		' </Panel>',
		'`',
	], (result, read) => {
		assert.equal(result.status, 0, result.output)
		let js = read()
		assert.match(js, /new PaintCacheableIfBlock\(/)
		assert.match(js, /\.updateRenderFn\(/)
		assert.match(js, /\.updateKey\(/)
		assert.match(js, /\.updateData\(/)
		assert.match(js, /new PaintProjectionSource\(/)
		assert.doesNotMatch(js, /\$connectionPart/)
		assert.match(js, /roots: \[(\$paint_\d+)\],\s+parts: \[\1, 1,/)
		assert.match(js, /\.project\(/)
		assert.equal((js.match(/new PaintForBlock\(/g) ?? []).length, 3)
		assert.match(js, /updateRenderFn\(function \(row, index\)/)
		assert.match(js, /row\.width \+ index/)
		assert.match(js, /pair => pair\[0\]/)
		assert.doesNotMatch(js, /lupos\.html|document\.|paint`|lu:for/)
	})
})


test('paint reports malformed controls, out-of-scope items, invalid keys and malformed slots', () => {
	compilePaint([
		"import {paint, Rect} from 'lupos.paint'",
		'declare const rows: {id: number}[]',
		'export const view = paint`',
		' <lu:else />',
		' <lu:if />',
		' <lu:for ${rows} />',
		' <lu:for ${item} of ${rows} key="missing"><Rect .width=${item.id} /></lu:for>',
		' <lu:for ${item} of ${rows} key=${row => row.invalid}><Rect .width=${item.bad} /></lu:for>',
		' <lu:for ${item} of ${rows} key="id" key="id" />',
		' <Rect .width=${item.id} />',
		' <slot name="${rows}" />',
		'`',
	], result => {
		assert.notEqual(result.status, 0)
		for (let pattern of [
			/must follow/, /must accept a parameter as condition/, /Use '<lu:for/,
			/missing/, /invalid/, /bad/, /one property name/, /Cannot find name 'item'/,
			/Unsupported attribute on <slot>/,
		]) {
			assert.match(result.output, pattern, result.output)
		}
	})
})


test('paint emits retained dynamic tags and narrows each lazy switch case', () => {
	compilePaint([
		"import {paint, Rect, Text} from 'lupos.paint'",
		'declare const shape: typeof Rect',
		'declare const data: {kind: 0, size: number} | {kind: 1, title: string}',
		'declare const shapes: (typeof Rect)[]',
		'export const view = paint`',
		' <lu:keyed ${data.kind} cache>',
		'  <lu:switch ${data.kind} cache>',
		'   <lu:case ${0}><${shape} .width=${data.size} @select=${id => id.toFixed()} /></lu:case>',
		'   <lu:default><Text>${data.title}</Text></lu:default>',
		'  </lu:switch>',
		' </lu:keyed>',
		' <lu:for ${Ctor} of ${shapes}><${Ctor} .width=${2} /></lu:for>',
		' <lu:cache>${data.kind === 1 ? paint`<Text>cached</Text>` : null}</lu:cache>',
		'`',
	], (result, read) => {
		assert.equal(result.status, 0, result.output)
		let js = read()
		assert.equal((js.match(/new PaintDynamicComponentBlock\(/g) ?? []).length, 2)
		assert.match(js, /new PaintCacheableKeyedBlock\(/)
		assert.match(js, /new PaintCacheableSwitchBlock\(/)
		assert.match(js, /new PaintCacheBlock\(/)
		assert.match(js, /\$node\.width = /)
		assert.match(js, /\$node\.isComponent\(\) \? \[\$node, 1\]/)
		assert.match(js, /\$node\.on\("select", (\$paint_\d+)\.handle, \1\)/)
		assert.doesNotMatch(js, /lupos\.html|document\.|paint`|lu:switch/)
	})
})


test('paint rejects invalid constructors, unexpected children, unsupported HTML and malformed controls', () => {
	compilePaint([
		"import {paint, Rect} from 'lupos.paint'",
		"import type {Row} from 'lupos.paint'",
		'class NotPaint {}',
		'class Required extends Rect { constructor(size: number) { super(); this.width = size } }',
		'let amount = 2',
		'export const view = paint`',
		' <Row /><${amount} /><${NotPaint} /><${Required} />',
		' <${Rect} .width=${"bad"} .locked=${true} .missing=${0} @select=${id => id.toUpperCase()} />',
		' <${Rect}><Rect /></>',
		' <div /><Rect style="bad" .width=${1} .width=${2} />',
		' <lu:keyed /><lu:keyed ${1} cache="wrong" />',
		' <lu:case ${0} /><lu:default />',
		' <lu:switch><lu:case /></lu:switch>',
		' <lu:switch ${amount}><lu:default /><lu:case ${2} /></lu:switch>',
		' <lu:switch ${amount}><Rect /></lu:switch>',
		' <lu:cache>${42}</lu:cache>',
		' <lu:cache><Rect /></lu:cache><lu:await ${amount} /><lu:portal />',
		'`',
	], result => {
		assert.notEqual(result.status, 0)
		for (let pattern of [
			/import type/, /not constructable/, /does not satisfy/, /Expected 1 arguments/,
			/TS2322/, /read-only property/, /missing/, /toUpperCase/, /cannot contain children/,
			/Expected a named paint element/, /\.property, @event/, /Duplicate paint attribute/,
			/parameter as key/, /Unsupported attribute on <lu:keyed>/, /must be contained in/,
			/parameter as switch expression/, /parameter as case condition/, /must be the last child/,
			/can only contain/, /requires a single template expression/, /CompiledTemplateResult<PaintTemplateMaker>/, /Unsupported paint control/,
		]) {
			assert.match(result.output, pattern, result.output)
		}
	})
})


test('paint specializes nullable and homogeneous slots and leaves mixed values dynamic', () => {
	compilePaint([
		"import {paint, Rect, PaintCompiledTemplateResult, PaintTemplateResult} from 'lupos.paint'",
		'export const resultConstructor = PaintTemplateResult',
		'const SIZE = 9',
		'declare const value: string | null',
		'declare const rect: Rect | undefined',
		'declare const row: PaintCompiledTemplateResult | null',
		'declare const rows: readonly PaintCompiledTemplateResult[]',
		'declare const nodes: Rect[]',
		'declare const mixed: (Rect | string)[]',
		'export const view = paint`<Rect .width=${SIZE} />${value}${rect}${row}${rows}${nodes}${mixed}`',
	], (result, read) => {
		assert.equal(result.status, 0, result.output)
		let js = read()
		for (let kind of ['Text', 'Node', 'TemplateResult', 'TemplateResultList', 'NodeList']) {
			assert.ok(js.includes('SlotContentType.' + kind + ')'), js)
		}
		assert.equal((js.match(/SlotContentType\./g) ?? []).length, 5)
		assert.match(js, /import [^\n]*\bPaintTemplateResult\b[^\n]*from ['"]lupos\.paint['"]/)
		assert.match(js, /import [^\n]*\bSlotContentType\b[^\n]*from ['"]lupos['"]/)
		assert.match(js, /\.width = SIZE/)
		assert.match(js, /\$previous\[0\] !== \$values\[0\]/)
	})
})


test('paint emits named outlets, lazy bindings and pending content with mapped types', () => {
	compilePaint([
		"import {paint, PaintComponent, Rect} from 'lupos.paint'",
		'class Panel extends PaintComponent {',
		' render() {return paint`<slot name="title">empty</slot><slot />`}',
		'}',
		'class custom { constructor(_rect: Rect) {} update(_n: number) {} }',
		'declare const maybe: {n: number} | undefined',
		'declare const load: Promise<Rect>',
		'export const view = paint`<Panel>',
		'<Rect slot="title" ?:custom=${maybe, maybe.n} />',
		'<lu:await ${load}><Rect :custom=${2} /></lu:await>',
		'</Panel>`',
	], (result, read) => {
		assert.equal(result.status, 0, result.output)
		let js = read()
		assert.match(js, /new PaintPartDelegator\(custom,/)
		assert.match(js, /maybe \? \[maybe.n\] : null/)
		assert.match(js, /\.updateAwait\(/)
		assert.doesNotMatch(js, /PaintAwaitBlock/)
		assert.match(js, /\.has\("title"\)/)
		assert.doesNotMatch(js, /lupos\.html|HTMLElement/)
	})
})


test('paint constructs only unreferenced unconditional update-only bindings directly', () => {
	compilePaint([
		"import {paint, Rect} from 'lupos.paint'",
		'class brush { constructor(_el: Rect) {} update(_n: number) {} }',
		'class retained extends brush { dispose() {} }',
		'class inherited extends retained {}',
		'class connectOnly extends brush { afterConnectCallback() {} }',
		'class leaveOnly extends brush { beforeDisconnectCallback() {} }',
		'export function view(size: number, selected: typeof brush, Tag: typeof Rect) {',
		' return paint`',
		'  <Rect :brush=${size} />',
		'  <Rect ?:brush=${size > 0, size} />',
		'  <Rect :brush=${size} :ref.binding=${() => {}} />',
		'  <${Tag} :brush=${size} />',
		'  <Rect :inherited=${size} :connectOnly=${size} :leaveOnly=${size} :selected=${size} />',
		' `',
		'}',
	], (result, read) => {
		assert.equal(result.status, 0, result.output)
		let js = read()
		assert.equal((js.match(/new brush\(/g) ?? []).length, 1)
		assert.match(js, /\?\?= new brush\([^)]+\)\)\.update\(\$values\[/)
		assert.equal((js.match(/new PaintPartDelegator\(brush,/g) ?? []).length, 3)
		assert.match(js, /let (\$paint_\d+) = new PaintRefBinding\(null, \$context\);[\s\S]*?new PaintPartDelegator\(brush, [^\n]*undefined, binding => \{\s*\1\.setRefValue\(binding\);/)
		for (let name of ['inherited', 'connectOnly', 'leaveOnly', 'selected']) {
			assert.ok(js.includes('new PaintPartDelegator(' + name + ','), name)
		}
	})
})


test('paint rejects invalid binding arguments, slot placement and promise results', () => {
	compilePaint([
		"import {paint, Rect, Row} from 'lupos.paint'",
		'class custom {constructor(_node: Rect) {} update(_v: number) {} }',
		'export const result = paint`<Row :custom=${4}>',
		' <Rect slot="title" :custom=${"bad"} ?:unknown="enabled" />',
		' <lu:await ${Promise.resolve({bad: true})} />',
		' <lu:await />',
		' ${Promise.resolve({unsupported: true})}',
		'</Row>`',
	], result => {
		assert.notEqual(result.status, 0)
		for (let pattern of [/a guard expression/, /direct child/, /string/, /Promise/, /unsupported/, /parameter as promise/, /Rect/]) {
			assert.match(result.output, pattern, result.output)
		}
	})
})


/** Run a real TypeScript language service over the paint mirror and map its results back. */
function checkPaintEditor(dir) {
	let fileName = path.join(dir, 'src.ts')
	let settings = ts.getParsedCommandLineOfConfigFile(path.join(dir, 'tsconfig.json'), {}, ts.sys)
	let program = ts.createProgram([fileName], settings.options)
	let source = program.getSourceFile(fileName)
	let document = buildTypeScriptMirror(ts, program, source)
	assert.ok(document)
	assert.doesNotMatch(document.mirrorText, /lupos\.html|HTMLElementTagNameMap/)

	let service = ts.createLanguageService({
		...ts.sys,
		getScriptFileNames: () => [fileName],
		getScriptVersion: () => '1',
		getCompilationSettings: () => settings.options,
		getCurrentDirectory: () => dir,
		getDefaultLibFileName: ts.getDefaultLibFilePath,
		getScriptSnapshot(file) {
			let value = path.resolve(file) === fileName ? document.mirrorText : ts.sys.readFile(file)
			return value === undefined ? undefined : ts.ScriptSnapshot.fromString(value)
		},
	})

	try {
		let start = source.text.indexOf('.width') + 1
		let at = capability => mapOriginalPositionToMirror(document, start, capability)
		let entries = service.getCompletionsAtPosition(fileName, at('completion'), {}).entries
		assert.ok(entries.some(entry => entry.name === 'width'))
		assert.ok(entries.some(entry => entry.name === 'layout'))
		let hover = service.getQuickInfoAtPosition(fileName, at('hover') + 1)
		assert.match(ts.displayPartsToString(hover.displayParts), /width: number/)
		let definition = service.getDefinitionAtPosition(fileName, at('definition') + 1)
		assert.ok(definition.some(item => item.fileName.endsWith('paint.d.ts') && item.name === 'width'))

		for (let capability of ['references', 'rename']) {
			let locations = capability === 'rename'
				? service.findRenameLocations(fileName, at(capability) + 1, false, false)
				: service.getReferencesAtPosition(fileName, at(capability) + 1)
			let spans = locations.filter(item => path.resolve(item.fileName) === fileName)
				.map(item => mapMirrorSpanToOriginal(document, item.textSpan, capability))
			assert.deepEqual(spans.map(span => span.start).sort((a, b) => a - b),
				[start, source.text.lastIndexOf('.width') + 1])
		}

		for (let word of ['Ctor', 'Rect', 'select', 'highlight']) {
			let original = source.text.lastIndexOf(word)
			let mapped = mapOriginalPositionToMirror(document, original, 'definition')
			let location = mapMirrorSpanToOriginal(document, {start: mapped, length: word.length}, 'definition')
			assert.deepEqual(location, {start: original, length: word.length})
		}
	}
	finally {
		service.dispose()
	}
}


test('paint editor resolves a dynamic constructor and shares property navigation with a static tag', () => {
	compilePaint([
		"import {paint as draw, Rect} from 'lupos.paint'",
		'declare const Ctor: typeof Rect',
		'class highlight { update(_n: number) {} }',
		'export const view = draw`<${Ctor} :highlight=${4} .width=${4} @select=${id => id.toFixed()} /><Rect .width=${5}></Rect>`',
	], (result, _read, dir) => {
		assert.equal(result.status, 0, result.output)
		checkPaintEditor(dir)
	})
})


test('paint reports structural diagnostics to editor consumers without emitting JavaScript', () => {
	compilePaint([
		"import {paint as draw, Rect} from 'lupos.paint'",
		'export const view = draw`<Rect><Rect /></Rect><lu:case ${2} /><slot extra="side" />`',
	], (result, _read, dir) => {
		assert.notEqual(result.status, 0)
		let file = path.join(dir, 'src.ts')
		let settings = ts.getParsedCommandLineOfConfigFile(path.join(dir, 'tsconfig.json'), {noEmit: true}, ts.sys)
		let host = ts.createCompilerHost(settings.options)
		let program = ts.createProgram([file], settings.options, host)
		let provider = createLuposMirrorDiagnosticProvider(program, host)
		let source = program.getSourceFile(file)
		let errors = provider.getSemanticDiagnostics(source)
		let spans = errors.map(error => source.text.slice(error.start, error.start + error.length))
		assert.deepEqual(spans.sort(), ['Rect', 'lu:case', 'extra="side"'].sort())
		assert.equal(provider.getSemanticDiagnostics(source), errors)
	})
})


test('the public transformer and editor entry points load from ES modules', async () => {
	let {default: transform} = await import('lupos/transformer')
	let {getPaintTemplateDiagnostics} = await import('lupos/mirror-provider')
	assert.equal(typeof transform, 'function')
	assert.equal(transform, require('lupos/transformer').default)
	assert.equal(typeof getPaintTemplateDiagnostics, 'function')
})


test('mixed templates emit distinct imports for the same block', () => {
	compilePaint([
		"import {paint, Rect} from 'lupos.paint'",
		"import {html} from 'lupos.html'",
		'export function view(show: boolean) {',
		' return [html`<lu:if ${show} cache><div></div></lu:if>`,',
		'  paint`<lu:if ${show} cache><Rect /></lu:if>`]',
		'}',
	], (result, read) => {
		assert.equal(result.status, 0, result.output)
		let js = read()
		assert.match(js, /new CacheableIfBlock\(/)
		assert.match(js, /new PaintCacheableIfBlock\(/)
		assert.match(js, /import [^\n]*\bPaintCacheableIfBlock\b[^\n]*from ['"]lupos\.paint['"]/)
		assert.match(js, /import [^\n]*\bCacheableIfBlock\b[^\n]*from ['"]lupos\.html['"]/)
	})
})


test('paint imports its own transition binding and emits local and global phase modifiers', () => {
	compilePaint([
		"import {paint, Path, fade, pathGrow} from 'lupos.paint'",
		'export const view = paint`<Path :transition.enter.global=${pathGrow()} :transition.leave=${fade()} />`',
	], (result, read) => {
		assert.equal(result.status, 0, result.output)
		let js = read()
		assert.match(js, /new PaintPartDelegator\(PaintTransitionBinding, [^\n]+\["enter", "global"\]\)/)
		assert.match(js, /new PaintPartDelegator\(PaintTransitionBinding, [^\n]+\["leave"\]\)/)
		assert.doesNotMatch(js, /lupos\.html/)
	})
})


test('paint diagnoses incompatible transition targets and conflicting modifiers', () => {
	compilePaint([
		"import {paint, Rect, fade, pathGrow} from 'lupos.paint'",
		'export const view = paint`<Rect :transition=${pathGrow()} />',
		'<Rect :transition.enter.leave=${fade()} /><Rect :transition.hidden=${fade()} />`',
	], result => {
		assert.notEqual(result.status, 0)
		assert.match(result.output, /Path/, result.output)
		assert.match(result.output, /conflicting transition modifier 'leave'/, result.output)
		assert.match(result.output, /conflicting transition modifier 'hidden'/, result.output)
	})
})



test('paint infers node, lexical binding, handler and property bag types', () => {
	compilePaint([
		"import {paint, Rect} from 'lupos.paint'",
		'class brush { size = 0; update(_value: number) {} }',
		'export function view(enabled: boolean) {',
		' let rect: Rect | null = null',
		' let result = paint`<Rect :ref=${rect} ?:brush=${enabled, 2}',
		'  :ref.binding=${b => b?.size.toFixed()} :props=${{width: 4}} .width=${8}',
		'  @select.once=${id => id.toFixed()} ?:on=${enabled, "select", id => id.toFixed()} />`',
		' return [result, () => rect]',
		'}',
	], (result, read) => {
		assert.equal(result.status, 0, result.output)
		let js = read()
		assert.match(js, /rect = \$ref/)
		assert.equal((js.match(/new PaintRefBinding\(/g) ?? []).length, 2)
		assert.doesNotMatch(js, /PaintPropsBinding/)
		assert.match(js, /new PaintPartDelegator\(PaintOnBinding,/)
		assert.match(js, /new PaintEventBinding\([^\n]+\["once"\]/)
		assert.doesNotMatch(js, /lupos\.html/)
	})
})


test('paint reports invalid references, inputs and event modifiers at their attributes', () => {
	compilePaint([
		"import {paint, Rect, Row} from 'lupos.paint'",
		'export let row: Row | null = null',
		'export const view = paint`<Rect :ref=${row} :props=${{width: "bad"}} />',
		'<Rect :ref.binding=${() => 0} @select.stop=${() => 0} :on=${"select", id => id.toUpperCase()} />',
		'<Rect :ref.el=${row} :props=${{locked: true}} @select.once.once=${() => 0} />',
		'<Rect :on=${"select"} ?:props=${true} />`',
	], result => {
		assert.notEqual(result.status, 0)
		for (let pattern of [/gap/, /not assignable to type 'number/, /preceding binding/, /toUpperCase/,
			/paint event modifier 'stop'/, /paint event modifier 'once'/, /assignment or callback/,
			/locked/, /requires an event name/, /single property bag/]) {
			assert.match(result.output, pattern, result.output)
		}
	})
})


test('HTML and Paint resolve :on independently without importing either binding', () => {
	compilePaint([
		"import {html} from 'lupos.html'",
		"import {paint, Rect} from 'lupos.paint'",
		'export function view(enabled: boolean) {',
		' return [html`<input @click=${e => e.clientX} :on=${"keydown", e => e.key} />',
		'  <button ?:on=${enabled, "click", e => e.clientY, {delegate: false}} />`,',
		'  paint`<Rect :on=${"select", id => id.toFixed()} />`]',
		'}',
	], (result, read) => {
		assert.equal(result.status, 0, result.output)
		let js = read()
		assert.match(js, /import [^\n]*\bOnBinding\b[^\n]*from ['"]lupos\.html['"]/)
		assert.match(js, /import [^\n]*\bPaintOnBinding\b[^\n]*from ['"]lupos\.paint['"]/)
		assert.equal((js.match(/new OnBinding\(/g) ?? []).length, 2)
		assert.match(js, /new Events\(/)
		assert.match(js, /new PaintPartDelegator\(PaintOnBinding,/)
		assert.doesNotMatch(js, /new on\(|import [^\n]*\bon\b[^\n]*from ['"]lupos\.html['"]/)
	})
})


test('HTML and Paint :props infer their own targets and reserve explicit inputs', () => {
	compilePaint([
		"import {Component, html} from 'lupos.html'",
		"import {paint, Rect} from 'lupos.paint'",
		'class Badge extends Component { label = "" }',
		'export function view(enabled: boolean) {',
		' return [html`<input :props=${{value: "a"}} .value=${"b"} />',
		'  <Badge ..label=${"b"} ?:props=${enabled, {label: "a"}} />`,',
		'  paint`<Rect :props=${{width: 1}} .width=${2} />`]',
		'}',
	], (result, read) => {
		assert.equal(result.status, 0, result.output)
		let js = read()
		assert.doesNotMatch(js, /new PropsBinding\(\$node_/)
		assert.match(js, /new PropsBinding\(\$com_\d+, \["label"\]\)/)
		assert.doesNotMatch(js, /PaintPropsBinding/)
	})
})


test('paint binds events directly and keeps only refs in the lifecycle list', () => {
	compilePaint([
		"import {paint, Rect, PaintGroup} from 'lupos.paint'",
		'export const view = paint`<PaintGroup :ref=${() => {}}><Rect @select=${() => {}} /></PaintGroup><Rect :ref=${() => {}} />`',
	], (result, read) => {
		assert.equal(result.status, 0, result.output)
		let js = read()
		assert.match(js, /let (\$paint_\d+) = new PaintRefBinding[\s\S]*?let (\$paint_\d+) = new EventBinding[\s\S]*?\.on\("select", \2\.handle, \2\)[\s\S]*?let (\$paint_\d+) = new PaintRefBinding[\s\S]*?parts: \[\1, 1, \3, 1\]/)
		assert.doesNotMatch(js, /listeners:|listenerCount:/)
		assert.doesNotMatch(js, /PaintRootTemplate|\$rootPart/)
		assert.doesNotMatch(js, /bindings:|undefined, false/)
	})
})


test('paint emits alternating receivers and positions for structural and disposal-only parts', () => {
	compilePaint([
		"import {paint, Rect} from 'lupos.paint'",
		'export function view(active: boolean) {',
		' return paint`<lu:if ${active} cache><Rect /></lu:if>`',
		'}',
	], (result, read) => {
		assert.equal(result.status, 0, result.output)
		let js = read()
		assert.match(js, /parts: \[\$paint_\d+, 1, \$paint_\d+, null\]/)
		assert.doesNotMatch(js, /parts: \[\s*\[/)
	})
})


test('props require no lifecycle parts, including when a reference follows', () => {
	compilePaint([
		"import {paint, Rect} from 'lupos.paint'",
		"import {html} from 'lupos.html'",
		'export function view(active: boolean, bag: {width: number}) {',
		' return [paint`<Rect :props=${bag} /><Rect ?:props=${active, bag} :ref.binding=${() => {}} />`,',
		'  html`<input ?:props=${active, {disabled: true}} :ref.binding=${() => {}} />`]',
		'}',
	], (result, read) => {
		assert.equal(result.status, 0, result.output)
		let js = read()
		assert.doesNotMatch(js, /new (?:Paint)?PartDelegator\(/)
		assert.match(js, /let (\$paint_\d+) = new PaintRefBinding\([\s\S]*?parts: \[\1, 1\]/)
		assert.match(js, /let (\$binding_\d+) = new RefBinding\([\s\S]*?parts: \[\s*\1,\s*1\s*\]/)
	})
})


test('HTML :props rejects duplicates, modifiers and incorrect argument counts', () => {
	compilePaint([
		"import {html} from 'lupos.html'",
		'export const view = html`<input :props=${{}} ?:props=${true, {}} />',
		' <input :props.extra=${{}} /><input ?:props=${true} />',
		' <input :props=${{}, {}} /><input :props="bad" />`',
	], result => {
		assert.notEqual(result.status, 0)
		assert.equal((result.output.match(/single property bag/g) ?? []).length, 5, result.output)
	})
})


test('paint gesture phases preserve options, modifiers and callback payloads alongside HTML', () => {
	compilePaint([
		"import {paint, Rect} from 'lupos.paint'",
		"import {html} from 'lupos.html'",
		'export function view(active: boolean) {',
		' return [paint`<Rect @slide:translate.stop=${(e, moves) => e.localPoint.x + moves.x}',
		'  ?:on=${active, "hold:start", e => e.localPoint.x, {becomeHoldAfterDuration: 40}} />`,',
		'  html`<div @slide:translate.once=${(e, moves) => e.changedTouches.length + moves.y} />`]',
		'}',
	], (result, read) => {
		assert.equal(result.status, 0, result.output)
		let js = read()
		assert.match(js, /const (\$modifiers_\d+) = .*?\$eventModifiers\("stop"\);[\s\S]*?new PaintEventBinding\(.+?"slide:translate".+?\1\)/)
		assert.match(js, /new PaintPartDelegator\(PaintOnBinding,/)
		assert.match(js, /const (\$modifiers_\d+) = .*?\$eventModifiers\("once"\);[\s\S]*?new Events\(.+?"slide:translate".+?\1\]/)
	})
})


test('gesture diagnostics exclude mouse filters and native registration', () => {
	compilePaint([
		"import {paint, Rect} from 'lupos.paint'",
		"import {html} from 'lupos.html'",
		'export const views = [paint`<Rect @slide:translate.left=${(e, moves) => moves.z}',
		' :on=${"hold:start", e => e.changedTouches, {becomeHoldAfterDuration: "bad"}} />`,',
		' html`<div @tap.capture=${() => {}} @slide:translate.native=${() => {}} />`]',
	], result => {
		assert.notEqual(result.status, 0)
		for (let pattern of [/paint event modifier 'left'/, /Property 'z'/, /changedTouches/, /not assignable to type 'number/,
			/Invalid gesture modifier 'capture'/, /'native' requires a DOM event/]) {
			assert.match(result.output, pattern, result.output)
		}
	})
})


test('fixed props and presentation bindings emit scoped writes without per-render bags', () => {
	compilePaint([
		"import {Component, html} from 'lupos.html'",
		"import {paint, Rect} from 'lupos.paint'",
		'class Badge extends Component { label = "" }',
		'export function view(width: number, active: boolean, color: string | null) {',
		' return [html`<input :props=${{size: width, title: "title"}} />',
		'  <Badge :props=${{label: "ok"}} />',
		'  <div :class=${{active, off: !active}} :style=${{color, "--test": "test"}} />',
		'  <div :class.on=${active} :style.width.px=${width} />`,',
		'  paint`<Rect :props=${{width}} .layout=${{grow: 1}} .visible=${active} />',
		'   <Rect :props=${{width: 8}} /><Rect .width=${-2 * 3} />`]',
		'}',
	], (result, read) => {
		assert.equal(result.status, 0, result.output)
		let js = read()
		assert.doesNotMatch(js, /new (?:PropsBinding|ClassBinding|StyleBinding|PaintPartDelegator)\(/)
		assert.match(js, /PropsBinding\.\$set\(\$node_\d+, "size", \$values\[\d+\], false\)/)
		assert.match(js, /PropsBinding\.\$set\(\$com_\d+, "label", "ok", true\)/)
		assert.equal((js.match(/classList\.toggle\(/g) ?? []).length, 3)
		assert.match(js, /style\.setProperty\("color", \$values\[\d+\] \?\? ""\)/)
		assert.match(js, /style\.setProperty\("--test", "test"/)
		assert.match(js, /style\.setProperty\("width", \$values\[\d+\] \+ "px"/)
		assert.match(js, /PaintPropsBinding\.\$set\(\$paint_\d+, "width", 8, false\)/)
		assert.doesNotMatch(js, /new PaintPropsBinding\(/)
		assert.match(js, /\.width = -6/)
		assert.match(js, /\.layout = \{ grow: 1 \}/)
		assert.match(js, /\$previous\[1\] !== \$values\[1\]/)
		assert.match(js, /new PaintCompiledTemplateResult\(.+?, \[width, active\], this\)/)
	})
})


test('calls, getters and excluded effects retain their evaluations and spread bindings update without lifecycle registration', () => {
	compilePaint([
		"import {Component, html} from 'lupos.html'",
		"import {paint, Rect} from 'lupos.paint'",
		'export class View extends Component {',
		' n = 0',
		' next() {return ++this.n}',
		' get count() {return ++this.n}',
		' view(bag: {width: number}, active: boolean) {',
		'  return [html`<input .size=${this.next()} .maxLength=${this.next()} />',
		'    <input .size=${this.count} .maxLength=${this.count} />',
		'    <input :props=${{size: this.next()}} .size=${3} />',
		'    <input ?:props=${active, {disabled: true}} />`,',
		'   paint`<Rect :props=${{...bag}} /><Rect ?:props=${active, {width: 2}} />`]',
		' }',
		'}',
	], (result, read) => {
		assert.equal(result.status, 0, result.output)
		let js = read()
		// Ignore the source template printed in the maker comment.
		let body = js.slice(js.indexOf('export class View'))
		assert.equal((body.match(/this\.next\(\)/g) ?? []).length, 3)
		assert.equal((body.match(/this\.count/g) ?? []).length, 2)
		assert.match(js, /new PropsBinding\(\$node_\d+, \["size"\]\)/)
		assert.doesNotMatch(js, /new PaintPartDelegator\(PaintPropsBinding,/)
		assert.equal((js.match(/new PaintPropsBinding\(/g) ?? []).length, 2)
		assert.match(js, /let \$binding_\d+ = \{ disabled: true \}/)
		assert.match(js, /const \$props_\d+ = \{ width: 2 \}/)
	})
})


test('binds receiver methods directly, merges scalar guards, and keeps effectful reads and handler fields dynamic', () => {
	compilePaint([
		"import {paint, Rect} from 'lupos.paint'",
		"import {html} from 'lupos.html'",
		'export class View {',
		' size = 10',
		' active = true',
		' hit(_id: number) {}',
		' handler = (_id: number) => {}',
		' next() {return ++this.size}',
		' view() {return [paint`<Rect .width=${this.size} .height=${this.size} @select.once=${this.hit} @slide:translate=${() => {}} />',
		'  <Rect .width=${this.size} @select=${this.handler} />',
		'  <Rect .width=${this.next()} /><Rect .width=${this.next()} />',
		'  <Rect ?:on=${this.active, "select", this.hit} />`,',
		'  html`<input .size=${this.size} .maxLength=${this.size} />`]}',
		'}',
	], (result, read) => {
		assert.equal(result.status, 0, result.output)
		let js = read()
		let body = js.slice(js.indexOf('export class View'))
		assert.match(js, /\.width = \$values\[0\];\s+\$paint_0.height = \$values\[0\]/)
		assert.match(js, /\.once\("select", \$context.hit, \$context\)/)
		assert.match(js, /\.on\("select", (\$paint_\d+)\.handle, \1\)/)
		assert.match(body, /this.handler/)
		assert.equal((body.match(/this\.next\(\)/g) ?? []).length, 2)
		assert.match(js, /\.update\(\$values\[\d+\], "select", \$context.hit\)/)
		assert.equal((js.match(/if \(\$latest_\d+ !== \$values/g) ?? []).length, 1)
	})
})


test('folds escaped HTML text and attributes and preserves dynamic markup and outer loop captures', () => {
	compilePaint([
		"import {paint, Rect} from 'lupos.paint'",
		"import {html} from 'lupos.html'",
		'export function view(rows: number[], offset: number) {',
		' return [html`<div title=${"A&B"} ?hidden=${false}>item ${"<test>"}</div>',
		'  <div title=${offset}></div><textarea>${"safe"}</textarea>`,',
		'  paint`<lu:for ${row} of ${rows}><Rect .width=${row + offset} /></lu:for>`]',
		'}',
	], (result, read) => {
		assert.equal(result.status, 0, result.output)
		let js = read()
		assert.match(js, /new HTMLMaker\(".+A&amp;B.+item &lt;test&gt;/)
		assert.match(js, /setAttribute\("title", \$values/)
		assert.match(js, /\.data = "safe"/)
		assert.match(js, /row => new PaintCompiledTemplateResult\(.+row \+ offset/)
	})
})


test('HTML and Paint loops separate collection tracking from item tracking', () => {
	compilePaint([
		"import {Observed, UnObserved} from 'lupos'",
		"import {paint, Rect} from 'lupos.paint'",
		"import {html} from 'lupos.html'",
		'class Passive implements UnObserved {size = 1}',
		'class Active implements Observed {size = 1}',
		'export class List implements Observed {',
		' rows: Passive[] = []',
		' active: UnObserved<Active[]> = []',
		' view() { return [',
		'  html`<lu:for ${row} of ${this.rows}><div>${row.size}</div></lu:for>`,',
		'  paint`<lu:for ${shape} of ${this.rows}><Rect .width=${shape.size} /></lu:for>`,',
		'  html`<lu:for ${item} of ${this.active}><div>${item.size}</div></lu:for>`,',
		'  paint`<lu:for ${entry} of ${this.active}><Rect .width=${entry.size} /></lu:for>`',
		' ] }',
		'}',
	], (result, read) => {
		assert.equal(result.status, 0, result.output)
		let js = read()
		assert.match(js, /trackGetOne\(this\.rows, ""\)/)
		assert.doesNotMatch(js, /trackGetOne\(this\.active, ""\)/)
		assert.doesNotMatch(js, /trackGetOne\((row|shape), "size"\)/)
		assert.match(js, /trackGetOne\(item, "size"\)/)
		assert.match(js, /trackGetOne\(entry, "size"\)/)
	})
})


test('groups only compatible component inputs in HTML and Paint', () => {
	let fixture = path.join(repositoryRoot, 'tests/src/template/slots/grouped-inputs.ts')
	compilePaint([
		fs.readFileSync(fixture, 'utf8'),
		"import {paint, Row} from 'lupos.paint'",
		'class Card extends Row {',
		' width = 0',
		' set changed(n: number) {this.width = n}',
		'}',
		'export function draw(n: number) {',
		' return paint`<Card .width=${n} .gap=${n} .changed=${n} /><Card .gap=${n} />`',
		'}',
	], (result, read) => {
		assert.equal(result.status, 0, result.output)
		let js = read()
		assert.equal((js.match(/trackSet\(\$com_\d+, "width", "height"\)/g) ?? []).length, 1)
		assert.match(js, /trackGetOne\(this, "_size"\)/)
		assert.match(js, /trackSetOne\(this, "_size"\)/)
		assert.doesNotMatch(js, /trackSetOne\(\$com_\d+, "size"\)/)
		assert.match(js, /trackSetOne\(\$com_\d+, "offset"\)/)
		assert.match(js, /trackSet\(\$paint_0, "width", "gap"\)/)
		assert.match(js, /trackSetOne\(\$paint_1, "gap"\)/)
		assert.doesNotMatch(js, /trackSetOne\(\$paint_0, "changed"\)/)
	})
})


test('component member caches respect a tag shadowed by a local class', () => {
	compilePaint([
		"import {Component, html} from 'lupos.html'",
		'class Card extends Component { width = 0; height = 0 }',
		'export function fields(n: number) {',
		' return html`<Card .width=${n} .height=${n} />`',
		'}',
		'export function accessors(n: number) {',
		' class Card extends Component {width = 0; set height(n: number) {this.width = n} }',
		' return html`<Card .width=${n} .height=${n} />`',
		'}',
	], (result, read) => {
		assert.equal(result.status, 0, result.output)
		let js = read()
		assert.equal((js.match(/trackSet\(\$com_\d+, "width", "height"\)/g) ?? []).length, 1)
		assert.match(js, /trackSetOne\(\$com_\d+, "height"\)/)
	})
})


test('initializes every latest value at declaration without initializing component references', () => {
	compilePaint([
		"import {Component, html} from 'lupos.html'",
		'class Card extends Component { label?: string }',
		'export function view(Type: typeof Card, label: string | undefined, active: boolean) {',
		' return html`<div ?hidden=${active} :class.active=${active} :style.color=${label}></div>',
		'  <${Type} ..label=${label} />`',
		'}',
	], (result, read) => {
		assert.equal(result.status, 0, result.output)
		let js = read()
		assert.match(js, /let (?:\$latest_\d+ = NaN, ){4}\$com_\d+;/)
		assert.doesNotMatch(js, /^\s*\$latest_\d+ = NaN;/m)

		// Replacing a dynamic component still invalidates the previous instance's input.
		assert.match(js, /\$com_\d+ = com;\s+\$latest_\d+ = \{\};/)
	})
})
