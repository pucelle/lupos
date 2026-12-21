const assert = require('node:assert/strict')
const test = require('node:test')
const ts = require('typescript')
const core = require('../cli/transformer/out/core')
const {TrackingArea} = require('../cli/transformer/out/lupos/tracking/area')
const {TrackingAreaState} = require('../cli/transformer/out/lupos/tracking/area-state')
const {TrackingAreaTree, TrackingAreaTypeMask} = require('../cli/transformer/out/lupos/tracking/area-tree')
const {createMirrorProgram} = require('../cli/transformer/out/mirror-provider/mirror-program')
const {MirrorSemanticService} = require('../cli/transformer/out/mirror-provider/semantic-service')
const {helperOfContext} = require('../cli/transformer/out/lupos-ts-module')


/** Reuse syntax trees like a watch build while isolating each Program's checker. */
function programFor(files) {
	let options = {target: ts.ScriptTarget.ES2024, noLib: true, types: []}
	let host = ts.createCompilerHost(options)
	host.getSourceFile = name => files.find(file => file.fileName === name)
	return ts.createProgram(files.map(file => file.fileName), options, host)
}


/** Create a raw source file with parent links for the transformer helpers. */
function source(name, content) {
	return ts.createSourceFile(name, content, ts.ScriptTarget.ES2024, true)
}


test('explicit method markers and negative lookups avoid unrelated members', () => {
	let file = source('methods.ts', [
		'class A {',
		'  /** @reads */',
		'  read() {}',
		'  ignored() {}',
		'  other() {}',
		'}',
		'let a = new A()',
		'a.read(); a.ignored(); a.ignored()',
	].join('\n'))
	let {access} = helperOfContext(ts, programFor([file]))
	let calls = file.statements.slice(2).map(item => item.expression.expression)
	assert.ok(access.isOfElementsReadAccess(calls[0]))
	assert.equal(access.getElementsAccess(calls[1]), undefined)
	assert.equal(access.getElementsAccess(calls[2]), undefined)
	assert.equal(access.trackingMetadata(file.statements[0].members[1]), access.trackingMetadata(file.statements[0].members[2]))
})


test('inherited method annotations remain local to the current Program', () => {
	let file = source('classes.ts', 'class Child extends Base {get() {} other() {}}\nlet child = new Child()\nchild.get(); child.other()')

	for (let name of ['reads', 'writes']) {
		let base = source('base.ts', '/** @trackMethods */\nclass Base {\n/** @' + name + ' */\nget() {}}')
		let {access} = helperOfContext(ts, programFor([file, base]))
		let get = file.statements[2].expression.expression
		let other = file.statements[3].expression.expression
		assert.deepEqual(access.getElementsAccess(get), {flags: name === 'reads' ? 1 : 2})
		assert.deepEqual(access.getElementsAccess(other), {flags: 1})
	}
})


/** Run the same file-local indexes as the compiler with a real transformation context. */
function withPrepass(file, run) {
	let program = programFor([file])
	let result = ts.transform(file, [context => node => {
		core.setTransformContext(context, {program: {getProgram: () => program}})
		core.createTransformSession(node)
		core.runSourceFilePrepass(node)
		run(core.transformContext.helper)
		return node
	}])
	result.dispose()
}


test('preorder intervals and child lists are local to the current raw tree', () => {
	let file = source('order.ts', 'a(b(c)); d()')
	let [first, last] = file.statements
	let inner = first.expression.arguments[0]
	withPrepass(file, () => {
		let tree = core.VisitTree
		assert.ok(tree.hasNode(file))
		assert.equal(tree.getIndex(file), 0)
		assert.ok(!tree.hasNode(source('other.ts', 'a(b(c)); d()')))
		assert.equal(tree.getFirstChild(file), first)
		assert.deepEqual(tree.getChildNodes(file), [first, last, file.endOfFileToken])
		assert.equal(tree.getChildNodes(inner.expression), undefined)
		assert.ok(tree.isAncestorOf(first, inner))
		assert.ok(!tree.isAncestorOf(first, first))
		assert.ok(!tree.isAncestorOf(first, last))
		assert.ok(tree.isPrecedingOfInChildFirstOrder(inner, first))
		assert.ok(tree.isPrecedingOf(first, last))
		assert.equal(tree.getChildNodes(ts.factory.createCallExpression(inner, undefined, [])), undefined)
	})
	withPrepass(source('other.ts', 'a()'), () => assert.ok(!core.VisitTree.hasNode(first)))
})


test('void decisions cache both outcomes without crossing Program boundaries', () => {
	let file = source('reuse.ts', [
		'function annotated(): void {}',
		'function numeric(): number {return 1}',
		'function inferred() {return getValue()}',
	].join('\n'))

	for (let result of ['void', 'number']) {
		let declarations = source('dependency.ts', 'declare function getValue(): ' + result)
		let helper = helperOfContext(ts, programFor([file, declarations]))
		let checker = helper.types.typeChecker
		let signature = checker.getSignatureFromDeclaration
		let calls = 0
		checker.getSignatureFromDeclaration = node => {
			calls++
			return signature(node)
		}

		let [annotated, numeric, inferred] = file.statements
		assert.ok(helper.isVoidReturning(annotated))
		assert.ok(!helper.isVoidReturning(numeric))
		assert.equal(calls, 0)
		assert.equal(helper.isVoidReturning(inferred), result === 'void')
		assert.equal(helper.isVoidReturning(inferred), result === 'void')
		assert.equal(calls, 1)
	}
})


test('void checks preserve Promise, alias and inferred return types', () => {
	let file = source('void.ts', [
		'interface Promise<T> {}',
		'type Result = Promise<void>',
		'function a() {}',
		'function b() { return 1 }',
		'function c(): Promise<void> { throw 1 }',
		'function d(): Result { throw 1 }',
		'function e(): Promise<number> { throw 1 }',
	].join('\n'))

	withPrepass(file, helper => {
		for (let fn of file.statements.slice(2)) {
			let type = helper.types.getReturnTypeOfSignature(fn)
			let text = helper.types.getTypeFullText(type)
			assert.equal(helper.isVoidReturning(fn), text === 'void' || text === 'Promise<void>')
		}
	})
})


test('manual tracking belongs to the immediate body and requires a bare call', () => {
	let file = source('manual.ts', [
		'function outer() { return () => trackGetOne(x, "p") }',
		'function f(x = trackSet()) { lib.trackGet() }',
		'function g() { if (x) trackSetOne(x, "p") }',
	].join('\n'))

	withPrepass(file, () => {
		let [outer, f, g] = file.statements
		let inner = outer.body.statements[0].expression
		let parent = {node: file, state: {}}
		let states = [outer, inner, f, g].map(node => {
			let area = {node, parent, type: TrackingAreaTypeMask.FunctionLike}
			return new TrackingAreaState(area).stopAnyTracking
		})
		assert.deepEqual(states, [false, true, false, true])
	})
})


test('mirror lookup preserves exact kinds, shortest copies, tie order and native fallback', () => {
	let file = source('original.ts', 'x.a; y')
	let mirror = source('mirror.ts', 'x.a; b; c; 1')
	let program = programFor([file])
	let checker = programFor([mirror]).getTypeChecker()
	let service = new MirrorSemanticService(program, ts.createCompilerHost({}))
	let mappings = [
		[0, 3, 0],
		[2, 3, 11],
		[2, 3, 5],
		[2, 3, 8],
		[5, 6, 11],
	].map(([originalStart, originalEnd, mirrorStart]) => ({
		kind: 'copied-expression',
		originalStart,
		originalEnd,
		mirrorStart,
		mirrorEnd: mirrorStart + originalEnd - originalStart,
	}))
	let context = {document: {mappings}, sourceFile: mirror, checker}
	service.getContext = () => context

	let access = file.statements[0].expression
	let native = file.statements[1].expression
	let resolved = service.resolveNode(access.name)
	assert.equal(resolved.checker, checker)
	assert.equal(resolved.node, mirror.statements[1].expression)
	assert.equal(service.resolveNode(access).node, mirror.statements[0].expression)
	assert.equal(service.resolveNode(native).checker, program.getTypeChecker())
	assert.equal(service.resolveNode(native).node, native)
	assert.equal(service.resolveNode(access.name), resolved)
	assert.equal(service.resolveNode(native), service.resolveNode(native))
})


test('interpolation skips clean trees and sees later registrations through synthetic wrappers', () => {
	let file = source('sparse.ts', 'a(); b(); c()')
	let [first, second, last] = file.statements
	let {Interpolator, InterpolationContentType} = core
	let normal = InterpolationContentType.Normal

	withPrepass(file, () => {
		assert.equal(Interpolator.outputSelf(file), file)
		let wrapper = ts.factory.createParenthesizedExpression(second.expression)
		Interpolator.replace(first.expression, normal, () => {
			Interpolator.replace(second.expression, normal, () => ts.factory.createIdentifier('later'))
			return ts.factory.createIdentifier('first')
		})

		let output = Interpolator.outputSelf(file)
		assert.equal(output.statements[0].expression.text, 'first')
		assert.equal(output.statements[1].expression.text, 'later')
		assert.equal(output.statements[2], last)
		assert.equal(Interpolator.outputSelf(wrapper).expression.text, 'later')

		Interpolator.remove(last)
		assert.equal(Interpolator.outputSelf(last), undefined)
	})
})


test('structural hashes preserve lexical dependencies, optional chains and computed keys', () => {
	let file = source('keys.ts', [
		'let obj, key',
		'obj.a.b; obj["a"].b; obj?.a.b; obj[key].b;',
		'{let obj; obj.a.b}',
	].join('\n'))
	let [declaration, dot, bracket, optional, computed, block] = file.statements
	let shadow = block.statements[1].expression

	withPrepass(file, () => {
		let {hashNode, hashMayNewNode} = core.Hashing
		let raw = hashNode(dot.expression)
		assert.equal(hashNode(bracket.expression).key, raw.key)
		assert.notEqual(hashNode(optional.expression).key, raw.key)
		assert.notEqual(hashNode(shadow).key, raw.key)
		let indirect = hashNode(computed.expression)
		assert.notEqual(indirect.key, raw.key)
		assert.deepEqual(indirect.usedDeclarations, [...declaration.declarationList.declarations])
		assert.deepEqual(raw.usedDeclarations, [declaration.declarationList.declarations[0]])

		let base = ts.factory.createIdentifier('obj')
		let access = ts.factory.createPropertyAccessExpression(base, 'a')
		let chain = ts.factory.createPropertyAccessExpression(access, 'b')
		assert.equal(hashMayNewNode(chain, dot.expression).key, raw.key)
		assert.equal(hashMayNewNode(chain, shadow).key, hashNode(shadow).key)
	})
})


test('area walks preserve sibling order, filter pruning and deep nesting', () => {
	let root = {children: []}
	let left = {children: []}
	let right = {children: []}
	let leaf = {children: []}
	root.children.push(left, right)
	left.children.push(leaf)

	let {walkInwardSelfFirst, walkInwardChildFirst} = TrackingAreaTree
	assert.deepEqual([...walkInwardSelfFirst(root)], [root, left, leaf, right])
	assert.deepEqual([...walkInwardChildFirst(root)], [leaf, left, right, root])
	assert.deepEqual([...walkInwardChildFirst(root, node => node !== left)], [right, root])
	assert.deepEqual([...walkInwardSelfFirst(root, node => node !== left)], [root, right])

	let current = leaf
	for (let i = 0; i < 12000; i++) {
		let child = {children: []}
		current.children.push(child)
		current = child
	}
	assert.equal([...walkInwardChildFirst(root)].length, 12004)
	assert.equal([...walkInwardSelfFirst(root)].length, 12004)
})


test('overloads, quoted keys and combined annotations share cached metadata', () => {
	let file = source('members.ts', [
		'class A {',
		'  "read"(): number',
		'  read(n: number): number',
		'  /** @reads */',
		'  read(n = 0) {return n}',
		'  /** @reads x @writes y */',
		'  both() {}',
		'  /** @writes */',
		'  "a-b"() {}',
		'  other() {}}',
		'let a = new A()',
		'a.read(); a.read(1); a.both(); a["a-b"](); a.other(); a.both()',
	].join('\n'))
	let {access} = helperOfContext(ts, programFor([file]))
	let entries = file.statements.slice(2).map(statement => statement.expression.expression)
	let both = {flags: 3, reads: ['x'], writes: ['y']}
	let read = {flags: 1}
	assert.deepEqual(entries.map(access.getElementsAccess), [read, read, both, {flags: 2}, undefined, both])
	assert.ok(access.isOfElementsReadAccess(entries[2]))
	assert.ok(access.isOfElementsWriteAccess(entries[2]))
})


test('mirror host checks newly created modules again after a failed resolution', () => {
	let options = {
		module: ts.ModuleKind.ESNext,
		moduleResolution: ts.ModuleResolutionKind.Bundler,
		noLib: true,
		types: [],
	}
	let host = ts.createCompilerHost(options)
	let directory = host.getCurrentDirectory().replaceAll('\\', '/')
	let path = directory + '/consumer.ts'
	let dependency = directory + '/dependency.ts'
	let files = new Map([[path, 'import {value} from "./dependency"; value']])
	host.fileExists = name => files.has(name)
	host.readFile = name => files.get(name)

	for (let present of [false, true]) {
		if (present) {
			files.set(dependency, 'export const value = 1')
		}

		let original = ts.createProgram([path], options, host)
		let mirror = createMirrorProgram(original, host, [])
		let missing = mirror.getSemanticDiagnostics().some(diagnostic => diagnostic.code === 2307)
		assert.equal(missing, !present)
	}
})


test('disabled captures skip semantic access checks but preserve control flow and nested functions', () => {
	let file = source('disabled.ts', [
		'function outer() {',
		'  trackGet(obj, "manual")',
		'  obj.read()',
		'  function inner() {return obj.x}',
		'  return',
		'}',
	].join('\n'))

	withPrepass(file, helper => {
		let fn = file.statements[0]
		let [, call, nested, exit] = fn.body.statements
		let root = new TrackingArea(TrackingAreaTypeMask.SourceFile, file, null, null)
		let outer = new TrackingArea(TrackingAreaTypeMask.FunctionLike, fn, root, null)
		let inner = new TrackingArea(TrackingAreaTypeMask.FunctionLike, nested, outer, null)
		let checks = 0
		helper.access.getElementsAccess = () => {
			checks++
		}

		outer.visitNode(call.expression.expression)
		outer.visitNode(exit)
		assert.ok(outer.state.flowInterruptionType)
		assert.equal(outer.state.isFlowInterrupted(), false)
		assert.equal(checks, 0)
		inner.visitNode(nested.body.statements[0].expression)
		assert.equal(checks, 1)
	})
})


test('whole-object dependencies distinguish a call target, its sources and spread assignments', () => {
	let file = source('whole.ts', 'Object.assign(a, b, c); Object.keys(a); [...a] = b; let c = [...b]')
	let {access} = helperOfContext(ts, programFor([file]))
	let [assign, keys, spread, copy] = file.statements
	let classify = access.getAllElementsAccessType
	assert.deepEqual(assign.expression.arguments.map(classify), ['set', 'get', 'get'])
	assert.equal(classify(assign.expression.expression), undefined)
	assert.equal(classify(keys.expression.arguments[0]), 'get')
	assert.equal(classify(spread.expression.left.elements[0].expression), 'set')
	assert.equal(classify(copy.declarationList.declarations[0].initializer.elements[0].expression), 'get')
})


test('each positional argument uses its own annotation before a repeated rest parameter', () => {
	let file = source('positional.ts', [
		'function apply(a: number, b: SetObserved<M>, ...rest: GetObserved<M>[]) {}',
		'apply(first, second, third, fourth)',
	].join('\n'))
	let {parameter} = helperOfContext(ts, programFor([file]))
	let call = file.statements[1].expression
	let items = parameter.walkDeconstructedArgumentTypeItems(call.arguments, parameter.getCallParameters(call))
	assert.deepEqual([...items].map(item => item.typeNode?.getText()), [
		'number', 'SetObserved<M>', 'GetObserved<M>[]', 'GetObserved<M>[]',
	])
})


test('call tracking preserves second-argument reads and writes, constructor and nested arguments', () => {
	let file = source('arguments.ts', [
		'import type {GetObserved as Read, SetObserved} from "lupos"',
		'function read(n: number, value: Read<Model>) {}',
		'function write(n: number, value: SetObserved<Model>) {}',
		'function unpack(n: number, options: {value: Read<Model>}) {}',
		'class A {constructor(n: number, value: SetObserved<Model>) {}}',
		'function call() {',
		'  read(1, obj); write(2, obj.child); read(3, (obj))',
		'  unpack(4, {value: nested}); new A(5, other)',
		'  return obj',
		'}',
	].join('\n'))

	withPrepass(file, () => {
		let fn = file.statements.at(-1)
		let root = new TrackingArea(TrackingAreaTypeMask.SourceFile, file, null, null)
		let area = new TrackingArea(TrackingAreaTypeMask.FunctionLike, fn, root, null)
		let captures = []
		area.mayAddTracking = (arg, type) => captures.push([arg.getText(), type])
		for (let statement of fn.body.statements.slice(0, -1)) {
			area.visitNode(statement.expression)
		}
		assert.deepEqual(captures, [
			['obj', 'get'],
			['obj.child', 'set'],
			['obj', 'get'],
			['nested', 'get'],
			['other', 'set'],
		])
	})
})


test('readonly and observation decisions remain specific to the receiver', () => {
	let file = source('receivers.ts', [
		'interface Model {value: number; readonly id: number; $internal: number}',
		'declare let a: Model, b: Model',
		'a.value; b.value; a.id; b.$internal',
	].join('\n'))

	withPrepass(file, helper => {
		let {ObservedChecker} = require('../cli/transformer/out/lupos/tracking/observed-checker')
		let [a, b, id, internal] = file.statements.slice(2).map(item => item.expression)
		assert.equal(helper.symbol.resolveDeclaration(a), helper.symbol.resolveDeclaration(b))
		helper.types.isElementsReadonly = node => node === b.expression
		assert.equal(helper.types.isReadonly(a), false)
		assert.equal(helper.types.isReadonly(b), true)
		assert.equal(helper.types.isReadonly(a), false)
		assert.equal(helper.types.isReadonly(id), true)
		assert.equal(ObservedChecker.getSelfObserved(internal), false)
	})
})


test('literal access declarations are shared within one Program and refreshed after edits', () => {
	let file = source('access.ts', 'declare let a: Model\na["value"]')
	let node = file.statements[1].expression
	for (let marker of ['/** @untracked */', '']) {
		let model = source('model.ts', 'interface Model {\n' + marker + '\nvalue: number}')
		let {access} = helperOfContext(ts, programFor([file, model]))
		let declarations = access.resolveAccessDeclarations(node)
		assert.equal(declarations[0], model.statements[0].members[0])
		assert.equal(access.resolveAccessDeclarations(node), declarations)
		assert.equal(access.trackingMetadata(declarations[0]).flags, marker ? 4 : 0)
	}
})


test('implicit arrow returns keep precedence over ordinary suspension markers', () => {
	let {TrackingHelper, FlowInterruptionTypeMask: flow} = require('../cli/transformer/out/lupos/tracking/helper')
	let file = source('flow.ts', 'async () => await work(); async () => {await work()}')
	let [implicit, block] = file.statements.map(statement => statement.expression.body)
	assert.equal(TrackingHelper.getFlowInterruptionType(implicit), flow.Return)
	assert.equal(TrackingHelper.getFlowInterruptionType(block), 0)
	assert.equal(TrackingHelper.getFlowInterruptionType(block.statements[0].expression), flow.Await)
})


test('prepass dispatch preserves registration order and includes only matching syntax kinds', () => {
	let file = source('dispatch.ts', 'outer(inner())')
	let sequence = []
	withPrepass(file, () => {})
	for (let name of ['first', 'last']) {
		core.defineSourceFilePrepass({
			kinds: [ts.SyntaxKind.CallExpression],
			enter(node, index) {
				if (node.getSourceFile() === file) {
					assert.equal(core.VisitTree.getIndex(node), index)
					sequence.push(name + ' enter ' + node.expression.text)
				}
			},
			leave(node, index) {
				if (node.getSourceFile() === file) {
					assert.equal(core.VisitTree.getIndex(node), index)
					assert.ok(core.VisitTree.isAncestorOf(node, node.expression))
					sequence.push(name + ' leave ' + node.expression.text)
				}
			},
		})
	}

	withPrepass(file, () => {})
	assert.deepEqual(sequence, [
		'first enter outer', 'last enter outer',
		'first enter inner', 'last enter inner',
		'first leave inner', 'last leave inner',
		'first leave outer', 'last leave outer',
	])
})


test('scope indexing preserves destructuring, escaped names, shadowing and temporary reservations', () => {
	let file = source('scopes.ts', [
		'const x = 1, \\u0061 = 2',
		'function f(arg, {value: alias}) {',
		'  let [a, b] = arg',
		'  { const x = 3; use(x) }',
		'  { use(x) }',
		'}',
	].join('\n'))
	withPrepass(file, () => {
		let tree = core.DeclarationScopeTree
		let [outer, fn] = file.statements
		let [array, shadow, empty] = fn.body.statements
		let scope = tree.findClosest(empty)
		assert.equal(scope.localVariables, undefined)
		assert.equal(scope.getVariableDeclaredOrReferenced('x'), outer.declarationList.declarations[0])
		assert.equal(scope.getVariableDeclaredOrReferenced('arg'), fn.parameters[0])
		assert.equal(scope.getVariableDeclaredOrReferenced('alias'), fn.parameters[1])
		assert.equal(scope.getVariableDeclaredOrReferenced('b'), array.declarationList.declarations[0])
		assert.equal(tree.findClosest(shadow).getVariableDeclaredOrReferenced('x'), shadow.statements[0].declarationList.declarations[0])
		assert.ok(tree.getTopmost().hasLocalVariable('\\u0061'))
		assert.equal(scope.localVariables, undefined)
		assert.equal(scope.makeUniqueVariable('temp'), 'temp0')
		assert.equal(scope.makeUniqueVariable('temp'), 'temp1')
	})
})


test('assignment candidates include logical writes, updates and delete but exclude comparisons', () => {
	let file = source('writes.ts', 'a ||= b; a &&= b; a ??= b; a **= b; a++; --a; delete a.x; a === b; !a; a ?? b')
	let {assign} = helperOfContext(ts, programFor([file]))
	let results = file.statements.map(statement => assign.isAssignment(statement.expression))
	assert.deepEqual(results, [true, true, true, true, true, true, true, false, false, false])
})


test('lazy assignment indexing sees later writes and respects lexical scope and evaluation order', () => {
	let file = source('index.ts', 'let x; x; { let x; x = 1 } x ||= 2; done()')
	let [, read, block, write, end] = file.statements
	withPrepass(file, () => {
		let tree = core.DeclarationScopeTree
		assert.equal(tree.assignmentMap, undefined)
		assert.equal(tree.assignmentsToIndex.length, 2)
		assert.equal(tree.whereWillBeAssignedBefore(read.expression, end), write.expression)
		assert.equal(tree.assignmentsToIndex.length, 0)
		assert.equal(tree.hasAssignedWithinNodeRange(read.expression, block), false)
		assert.equal(tree.haveOrWillBeAssigned(read.expression), true)
		assert.equal(tree.haveOrWillBeAssigned(end.expression.expression), false)
	})
})


test('late ranges, node roles and custom captures end in order and stay file-local', () => {
	let {TrackingRanges} = require('../cli/transformer/out/lupos/tracking/ranges')
	let {TrackingPatch} = require('../cli/transformer/out/lupos/tracking/patch')
	let {getTrackingTraversal} = require('../cli/transformer/out/lupos/tracking/traversal')
	let file = source('ranges.ts', 'a(); b(); c()')
	let [first, second, last] = file.statements
	let role = TrackingAreaTypeMask.ConditionalContent
	withPrepass(file, () => {
		let state = getTrackingTraversal()
		assert.equal(state.rangesByStart, undefined)
		assert.equal(state.customCaptured, undefined)
		assert.equal(state.additionalTypes, undefined)

		TrackingAreaTree.enterNode(file)
		let root = state.current
		let outer = TrackingRanges.markRange(file, first, last, role)
		TrackingAreaTree.leaveNode(first, TrackingAreaTree.enterNode(first))
		assert.equal(state.current, TrackingRanges.getAreaByRangeId(outer))

		let inner = TrackingRanges.markRange(file, second, last, role)
		TrackingAreaTree.leaveNode(second, TrackingAreaTree.enterNode(second))
		assert.equal(state.current, TrackingRanges.getAreaByRangeId(inner))

		TrackingAreaTree.specifyType(last, role)
		TrackingPatch.addCustomTracking(last.expression, 'get', last.expression, 'x')
		assert.equal(TrackingPatch.getCustomTrackingItemsByNode(last.expression).length, 1)
		assert.ok(TrackingAreaTree.enterNode(last))
		assert.equal(state.current.parent, TrackingRanges.getAreaByRangeId(inner))
		TrackingAreaTree.leaveNode(last, true)
		assert.equal(state.current, root)
		TrackingAreaTree.leaveNode(file, true)
		assert.equal(state.current, null)
	})

	withPrepass(file, () => {
		let state = getTrackingTraversal()
		assert.equal(state.rangesByStart, undefined)
		assert.equal(state.additionalTypes, undefined)
		assert.equal(TrackingPatch.getCustomTrackingItemsByNode(last.expression), undefined)
	})
})


test('ordinary strings and comments leave the mirror builder dormant across revisions', () => {
	let plain = source('plain.ts', 'let x = `value ${1}` // tag`a`')
	let program = programFor([plain])
	let service = new MirrorSemanticService(program, ts.createCompilerHost({}))
	assert.equal(service.getContext(plain), null)
	assert.equal(service.resolveNode(plain.statements[0]).checker, program.getTypeChecker())
	assert.equal(service.mirrorBuilder, null)

	let nested = source('plain.ts', 'let x = `value ${tag`content`}`')
	let next = new MirrorSemanticService(programFor([nested]), ts.createCompilerHost({}), service)
	assert.equal(next.previousService, null)
	assert.equal(next.getContext(nested), null)
	assert.equal(next.mirrorBuilder, null)
})


test('descendant searches include the root and stop before later siblings', () => {
	let file = source('search.ts', 'a(b(c)); d()')
	let helper = helperOfContext(ts, programFor([file]))
	let seen = []
	assert.ok(helper.someInward(file, node => {
		if (ts.isIdentifier(node)) {
			seen.push(node.text)
		}

		return ts.isIdentifier(node) && node.text === 'b'
	}))
	assert.deepEqual(seen, ['a', 'b'])
	assert.equal(helper.someInward(file, ts.isSourceFile), true)
	assert.equal(helper.someInward(file, ts.isAwaitExpression), false)
})


test('readonly and primitive receiver facts follow the program that owns the checker', () => {
	let file = source('use.ts', 'value.length')
	let receiver = file.statements[0].expression.expression
	for (let type of ['string', 'Readonly<{length: number}>', '{length: number}']) {
		let decl = source('value.ts', 'type Readonly<T> = T; declare let value: ' + type)
		let {types} = helperOfContext(ts, programFor([decl, file]))
		for (let i = 0; i < 2; i++) {
			assert.equal(types.isElementsReadonly(receiver), type.startsWith('Readonly'))
			assert.equal(types.isValueExpression(receiver), type === 'string')
		}
	}
})


test('syntax dispatch retains generic visitors and registration order after late additions', () => {
	let first = source('first.ts', 'f()')
	let second = source('second.ts', 'g()')
	let events = []

	/** Record only the two local sources since registrations live for the process. */
	function record(label) {
		return node => {
			if (node === first.statements[0].expression || node === second.statements[0].expression) {
				events.push(label)
				return () => events.push(label + ' done')
			}
		}
	}

	/** Visit through the normal registration and completion machinery. */
	function run(file) {
		let program = programFor([file])
		let {CompilerDiagnosticModifier} = require('../cli/compiler/out/patch')
		let result = ts.transform(file, [context => core.transformer(context, {
			program: {getProgram: () => program},
			compilerDiagnosticModifier: new CompilerDiagnosticModifier(),
		})])
		result.dispose()
	}

	core.defineVisitor(ts.SyntaxKind.CallExpression, record('first'))
	run(first)
	core.defineVisitor(record('generic'))
	core.defineVisitor(ts.SyntaxKind.CallExpression, record('last'))
	run(second)
	assert.deepEqual(events, [
		'first', 'first done',
		'first', 'generic', 'last', 'first done', 'generic done', 'last done',
	])
})


test('adding and removing an aliased template switches the mirror builder on and off', () => {
	let previous
	for (let content of [
		'export const plain = 1',
		"import {html as h} from 'lupos.html'; export const view = h`<img .width=${1} />`",
		'export const plain = 1',
	]) {
		let file = source('view.ts', content)
		let program = programFor([file])
		let service = new MirrorSemanticService(program, ts.createCompilerHost(program.getCompilerOptions()), previous)
		let expected = content.startsWith('import')
		assert.equal(!!service.getContext(file), expected)
		assert.equal(!!service.mirrorBuilder, expected)
		previous = service
	}
})


test('mirror hosts return the underlying source when TypeScript redirects a duplicate package', () => {
	let file = source('package.d.ts', 'export declare const x: number')
	let program = programFor([file])
	let redirected = Object.create(file)
	redirected.redirectInfo = {unredirected: file}
	let getSourceFile = program.getSourceFile
	program.getSourceFile = name => name === file.fileName ? redirected : getSourceFile(name)

	let host = ts.createCompilerHost(program.getCompilerOptions())
	let first = createMirrorProgram(program, host, [])
	assert.equal(first.getSourceFile(file.fileName), file)
	let next = createMirrorProgram(program, host, [], first)
	assert.equal(next.getSourceFile(file.fileName), file)
})
