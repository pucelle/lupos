import {Connectable, effect, getIncrementalId, Observed, UnObserved, GetObserved, reads, writes as change, trackMethods, untracked} from 'lupos'


/** Interface declarations can express the same contract. */
export interface Counter {
	/** @reads x */
	value(): number

	/** @writes x */
	reset(): void
}


/** Default queries, explicit changes and opt-outs. */
@trackMethods
export class Position {
	x = 0
	y = 0

	/** Read the whole position. */
	sum() {
		return this.x + this.y
	}

	/** Only read the horizontal coordinate. */
	@reads('x')
	horizontal() {
		return this.x
	}

	/** Mutate one axis. */
	@change('y')
	moveY() {
		this.y++
	}

	/** Both keys are siblings. */
	@change('x', 'y')
	move() {
		this.x++
		this.y++
	}

	/** No receiver dependency. */
	@untracked
	debug() {
		return this.y
	}

	/** Callback parameters inherit observation from the collection. */
	each(fn: (item: {value: number}) => number) {
		return fn({value: this.x})
	}

	/** Invoke a receiver write and an argument read. */
	@change
	copy(other: GetObserved<Position>) {
		this.x = other.x
		this.y = other.y
	}
}


/** Inherited writes take precedence over a default read. */
export class Child extends Position {
	override moveY() {
		this.y += 2
	}
}


/** Only observed receivers emit dependencies. */
export class View implements Observed {
	position = new Child()
	other = new Position()
	raw: UnObserved<Position> = new Position()

	/** Track one key only. */
	horizontal() {
		return this.position.horizontal()
	}

	/** Use the default. */
	sum() {
		return this.position.sum()
	}

	/** Invalidate one key. */
	moveY() {
		this.position.moveY()
	}

	/** Invalidate both keys. */
	move() {
		this.position.move()
	}

	/** Take a reference without calling it. */
	extract() {
		return this.position.move
	}

	/** No receiver dependency for ignored calls. */
	debug() {
		this.raw.move()
		return this.position.debug() + this.raw.sum()
	}

	/** Access an item supplied by an observed receiver. */
	item() {
		return this.position.each(item => item.value)
	}

	/** Normal mutations suppress incidental reads. */
	copy() {
		this.position.copy(this.other)
	}

	/** Read an optional receiver. */
	optional(value?: Observed<Position>) {
		return value?.horizontal()
	}

	/** Optional writes require a guard. */
	optionalWrite(value?: Observed<Position>) {
		value?.move()
	}

	/** Read through a typed interface. */
	read(value: Observed<Counter>) {
		return value.value()
	}

	/** Write through a typed interface. */
	reset(value: Observed<Counter>) {
		value.reset()
	}
}


/** Effects capture argument dependencies alongside receiver writes. */
export class Synchronizer implements Connectable {
	readonly iid = getIncrementalId()
	source: Observed<Position> = new Position()
	destination: Observed<Position> = new Position()

	onCreated() {}
	onConnected() {}
	onWillDisconnect() {}

	/** A tracking annotation must leave the effect lifecycle intact. */
	@untracked
	@effect
	synchronize() {
		this.destination.copy(this.source)
	}
}
