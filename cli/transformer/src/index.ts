import {transformer} from './core'
import {emitComponentDeclarations} from './lupos.html/hydration-hash'
import './lupos'
import './lupos.html'
import './template'
import './esm'
import './svg'


export default Object.assign(transformer, {afterDeclarations: emitComponentDeclarations})
