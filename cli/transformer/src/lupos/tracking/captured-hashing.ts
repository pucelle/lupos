import {DeclarationScope, Hashing, HashKey, Packer} from '../../core'
import {CapturedItem, TrackingCapturer} from './capturer'


// Nonnegative indices are structural key pairs. The two negative indices represent wildcards.
const WHOLE_READ = -2
const WHOLE_WRITE = -1


/** Identity of a captured access within one transformation. */
export interface CapturedHash {

	/** Even indices are reads, followed by the corresponding write. */
	index: number

	/** Captured item. */
	item: CapturedItem

	/** Receiver structural key. */
	expHashKey: HashKey

	/** Property structural key, or `null` when all properties are captured. */
	keyHashKey: HashKey | null

	/** The variable declaration scopes that current node used. */
	usedScopes: DeclarationScope[]
}


/** Manage a group of captured items hash result. */
export class CapturedHashMap {

	/** Make a hash map from items. */
	static fromCapturedItems(items: Iterable<CapturedItem>): CapturedHashMap {
		let map = new CapturedHashMap()

		for (let item of items) {

			// Has been referenced, will be replaced.
			if (item.referencedAtInternal) {
				continue
			}

			let hashed = CapturedHashing.hash(item)
			if (!map.covers(hashed)) {
				map.add(hashed)
			}
		}

		return map
	}

	/** Make a hash map from intersection of several capturers. */
	static fromCapturersIntersection(capturers: TrackingCapturer[]): CapturedHashMap {
		let map = CapturedHashMap.fromCapturedItems(capturers[0].iterateNotReferencedImmediateRunAndAlwaysRunCapturedItems())
			
		for (let i = 1; i < capturers.length; i++) {
			let mapI = CapturedHashMap.fromCapturedItems(capturers[i].iterateNotReferencedImmediateRunAndAlwaysRunCapturedItems())
			map.intersect(mapI)
		}

		// Replace item, or it will mix with descendant items and cause can't eliminate them.
		map.replaceItems()

		return map
	}

	/** Make a hash map from union of several capturers. */
	static fromCapturersUnion(capturers: TrackingCapturer[]): CapturedHashMap {
		return CapturedHashMap.fromCapturedItems(capturers.flatMap(capturer => {
			return [...capturer.iterateNotReferencedImmediateRunAndAlwaysRunCapturedItems()]
		}))
	}


	/** Keep insertion order by receiver, then by property and access type. */
	private map = new Map<HashKey, Map<number, CapturedHash>>();

	/** Iterate in source order without materializing the keys. */
	*items(): Iterable<CapturedItem> {
		for (let bucket of this.map.values()) {
			for (let hash of bucket.values()) {
				yield hash.item
			}
		}
	}

	/** A write covers a read of the same property, including whole-object writes. */
	covers(hash: CapturedHash): boolean {
		let bucket = this.map.get(hash.expHashKey)
		if (!bucket) {
			return false
		}

		return bucket.has(hash.index) || bucket.has(WHOLE_WRITE)
			|| hash.item.type === 'get' && (bucket.has(hash.index + 1) || bucket.has(WHOLE_READ))
	}

	/** Identify the surviving capture after a later wildcard replaced individual keys. */
	has(hash: CapturedHash): boolean {
		return this.map.get(hash.expHashKey)?.get(hash.index)?.item === hash.item
	}

	/** Add an uncovered dependency, preserving explicit writes when adding a wildcard read. */
	add(hash: CapturedHash) {
		let bucket = this.map.get(hash.expHashKey)
		if (!bucket) {
			bucket = new Map()
			this.map.set(hash.expHashKey, bucket)
		}
		else if (hash.index === WHOLE_WRITE) {
			bucket.clear()
		}
		else if (hash.index === WHOLE_READ) {
			for (let [index, entry] of bucket) {
				if (entry.item.type === 'get') {
					bucket.delete(index)
				}
			}
		}

		bucket.set(hash.index, hash)
	}

	/** Intersections require an exact key and access type on every path. */
	intersect(map: CapturedHashMap) {
		for (let [receiver, bucket] of this.map) {
			let other = map.map.get(receiver)
			if (other) {
				for (let index of bucket.keys()) {
					if (!other.has(index)) {
						bucket.delete(index)
					}
				}
			}

			if (!other || !bucket.size) {
				this.map.delete(receiver)
			}
		}
	}

	/** Hoisted items need their own identity so the branch copies can be eliminated. */
	replaceItems() {
		for (let bucket of this.map.values()) {
			for (let [index, hash] of bucket) {
				bucket.set(index, {...hash, item: {...hash.item}})
			}
		}
	}

	/** Copy only on the first branch-local addition. */
	clone() {
		let copy = new CapturedHashMap()

		for (let [key, bucket] of this.map) {
			copy.map.set(key, new Map(bucket))
		}

		return copy
	}
}


/** It helps to hash all captured item. */
export namespace CapturedHashing {

	/** Each captured item belongs to one source traversal and can be visited by several parents. */
	const CACHE = new WeakMap<CapturedItem, CapturedHash>()
	
	/** Hash the receiver, dependency key, and declaration scopes used by a capture. */
	export function hash(item: CapturedItem): CapturedHash {
		let cached = CACHE.get(item)
		if (cached) {
			return cached
		}

		let expHash = Hashing.hashMayNewNode(item.exp, item.node)
		let keyHashKey: HashKey | null = null
		let usedScopes = expHash.usedScopes

		if (typeof item.key === 'string') {
			keyHashKey = item.key === '' ? null : Hashing.hashString(item.key)
		}
		else {
			let key = typeof item.key === 'number' ? Packer.createNumeric(item.key) : item.key
			let keyHash = Hashing.hashMayNewNode(key, item.node)
			keyHashKey = keyHash.key
			usedScopes = [...usedScopes, ...keyHash.usedScopes]
		}

		let index = keyHashKey === null ? WHOLE_READ : keyHashKey * 2

		let hash = {
			index: item.type === 'get' ? index : index + 1,
			item,
			expHashKey: expHash.key,
			keyHashKey,
			usedScopes,
		}

		CACHE.set(item, hash)
		return hash
	}
}
