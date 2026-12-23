const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')
const {withWatchRealpaths} = require('../cli/compiler/out/compiler/watch-realpath')
const {repositoryRoot} = require('./compiler-test-helpers.cjs')


test('watch shares exact lookups within a build and observes replacement links on the next save', t => {
	let root = fs.mkdtempSync(path.join(repositoryRoot, '.compiler-paths-'))
	t.after(() => fs.rmSync(root, {recursive: true, force: true}))

	let first = path.join(root, 'first')
	let second = path.join(root, 'second')
	let link = path.join(root, 'dependency')
	let nested = path.join(root, 'nested', 'dependency')
	fs.mkdirSync(first)
	fs.mkdirSync(second)
	fs.mkdirSync(path.dirname(nested))
	fs.symlinkSync(first, link, 'junction')
	fs.symlinkSync(second, nested, 'junction')

	let calls = []
	let host = {
		realpath(file) {
			calls.push(file)
			return fs.realpathSync.native(file)
		},
		setTimeout(callback, ms, ...args) {
			assert.equal(ms, 250)
			return () => callback(...args)
		},
	}

	let update
	withWatchRealpaths(host, () => {
		let mirror = {...host}
		assert.equal(host.realpath(link), fs.realpathSync.native(first))
		assert.equal(mirror.realpath(link), fs.realpathSync.native(first))
		assert.equal(mirror.realpath(nested), fs.realpathSync.native(second))
		assert.deepEqual(calls, [link, nested])

		update = host.setTimeout(file => {
			assert.equal(host.realpath(file), fs.realpathSync.native(second))
			assert.equal(mirror.realpath(file), fs.realpathSync.native(second))
		}, 250, link)
	})

	fs.unlinkSync(link)
	fs.symlinkSync(second, link, 'junction')
	update()
	assert.deepEqual(calls, [link, nested, link])
})


test('watch forgets missing packages and releases cached values when a build fails', () => {
	let installed = new Map()
	let host = {realpath: file => installed.get(file) ?? file}

	assert.throws(() => withWatchRealpaths(host, () => {
		assert.equal(host.realpath('pkg'), 'pkg')
		installed.set('pkg', 'new')
		assert.equal(host.realpath('Pkg'), 'Pkg')
		assert.equal(host.realpath('pkg'), 'pkg')
		throw new Error('build failed')
	}), /build failed/)

	assert.equal(host.realpath('pkg'), 'new')
	installed.set('pkg', 'updated')
	assert.equal(host.realpath('pkg'), 'updated')
})


test('watch preserves hosts without a realpath implementation', () => {
	let host = {}
	let started = false
	withWatchRealpaths(host, () => {
		started = true
	})
	assert.equal(started, true)
	assert.equal(host.realpath, undefined)
})
