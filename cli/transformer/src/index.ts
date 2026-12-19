import ts from 'typescript'
import {transformer} from './core'
import {emitUntrackedDeclarations} from './lupos/decorators/untracked'
import {emitComponentDeclarations} from './lupos.html/hydration-hash'
import './lupos'
import './lupos.html'
import './template'
import './esm'
import './svg'


/** Preserve compiler metadata needed by downstream projects. */
function afterDeclarations(program: ts.Program): ts.TransformerFactory<ts.SourceFile | ts.Bundle> {
	return context => {
		let fields = emitUntrackedDeclarations(program)(context)
		let components = emitComponentDeclarations(program)(context)
		return root => components(fields(root))
	}
}


export default Object.assign(transformer, {afterDeclarations})
