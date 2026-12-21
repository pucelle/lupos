/** 
 * `Observed` means we are observing this object, and can track all the
 * mutations of it's properties, and sub properties.
 * 
 * You may declare a variable / property / parameter as `Observed<...>` type,
 * or use as expression `a as Observed<...>`,
 * or make a class declaration implements `Observed`,
 * or make a type parameter extends `Observed<...>`.
 */
export type Observed<T = any> = T

/** 
 * `UnObserved` means we will stop observing this object.
 * 
 * You may declare a variable / property / parameter as `UnObserved<...>` type,
 * or use as expression `a as UnObserved<...>`,
 * or make a class declaration implements `UnObserved` to overwrite super,
 * or make a type parameter extends `UnObserved<...>`.
 */
export type UnObserved<T = any> = T



/** 
 * It a parameter is of type `GetObserved<...>`, it indicates that
 * the implementation will get elements of this parameter.
 * 
 * It's full name should be `GetObserved`,
 * but since it uses frequently, `Get` get omitted.
 * 
 * Note this type doesn't affect compiling of the function declaration,
 * but affect the compiling of the places where use this function.
 * So, normally it runs fast, and also can be tracked as a property of an observed.
 */
export type GetObserved<T extends object = object> = T

/** 
* It a parameter is of type `SetObserved<...>`, it indicates that
 * the implementation will set elements of this parameter.
 *
 * Note this type doesn't affect compiling of the function declaration,
 * but affect the compiling of the places where use this function.
 * So, normally it runs fast, and also can be tracked as a property of an observed.
 */
export type SetObserved<T extends object = object> = T
