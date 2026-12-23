import ts from 'typescript'
import {transformer} from './core'
import {emitTrackingDeclarations} from './lupos/decorators/untracked'
import {emitComponentDeclarations, getDeclarationMetadata} from './lupos.html/hydration-hash'
import {releaseMirrorQueryCaches} from './mirror-provider/semantic-service'
import './lupos'
import './lupos.html'
import './template'
import './esm'
import {getEmbeddedSVGPaths} from './svg'


/** Preserve compiler metadata needed by downstream projects. */
function afterDeclarations(program: ts.Program): ts.TransformerFactory<ts.SourceFile | ts.Bundle> {
	return context => {
		let tracking = emitTrackingDeclarations(program)(context)
		let components = emitComponentDeclarations(program)(context)
		return root => components(tracking(root))
	}
}


export default Object.assign(transformer, {
	afterDeclarations,
	getDeclarationMetadata,
	afterEmit: releaseMirrorQueryCaches,
	getEmbeddedSVGPaths,
})
