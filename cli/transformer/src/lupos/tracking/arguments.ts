import ts from 'typescript'
import {transformContext} from '../../core'


/** Direct parameter annotations or a request for the full destructuring walker. */
type ArgumentTracking = 'get' | 'set'
type ParameterPlan = (ArgumentTracking | undefined)[] | 'complex' | null


/** Declarations shared across source files can resolve differently in another Program. */
const plans = new WeakMap<ts.Program, WeakMap<ts.NodeArray<ts.ParameterDeclaration>, ParameterPlan>>()


/** Resolve positional annotations once, including negative results. */
export function getParameterPlan(parameters: ts.NodeArray<ts.ParameterDeclaration>): ParameterPlan {
	let program = transformContext.program
	let cache = plans.get(program)

	if (!cache) {
		cache = new WeakMap()
		plans.set(program, cache)
	}

	let plan = cache.get(parameters)
	if (plan === undefined) {
		plan = buildParameterPlan(parameters)
		cache.set(parameters, plan)
	}

	return plan
}


/** Nested types can carry annotations on individual fields or tuple elements. */
function buildParameterPlan(parameters: ts.NodeArray<ts.ParameterDeclaration>): ParameterPlan {
	let plan: ParameterPlan = null

	for (let i = 0; i < parameters.length; i++) {
		let parameter = parameters[i]
		let type = parameter.type

		if (parameter.dotDotDotToken || !ts.isIdentifier(parameter.name)) {
			return 'complex'
		}

		if (!type) {
			continue
		}

		if (ts.isTypeLiteralNode(type) || ts.isArrayTypeNode(type) || ts.isTupleTypeNode(type)) {
			return 'complex'
		}
		
		if (ts.isTypeReferenceNode(type)) {
			let name = transformContext.helper.types.getTypeNodeReferenceName(type)?.text
			if (name === 'Array' || name === 'ReadonlyArray') {
				return 'complex'
			}
		}

		let tracking = getArgumentTracking(type)
		if (tracking) {
			plan ??= []
			plan[i] = tracking
		}
	}

	return plan
}


/** Resolve imported aliases with the same symbol rules on both argument paths. */
export function getArgumentTracking(type: ts.TypeNode): ArgumentTracking | undefined {
	let resolved = transformContext.helper.symbol.resolveImport(type)
	if (resolved?.moduleName === 'lupos') {
		if (resolved.memberName === 'GetObserved') {
			return 'get'
		}
		else if (resolved.memberName === 'SetObserved') {
			return 'set'
		}
	}

	return undefined
}
