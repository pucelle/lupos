import compiler from './out/index.js'


/** Expose the TypeScript default export directly to native ES module consumers. */
export default compiler.default
