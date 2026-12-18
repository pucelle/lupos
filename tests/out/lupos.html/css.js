import { Component, css, addComponentStyle } from 'lupos.html';
export class TestNormalStyle extends Component {
    static HydrationHash = "3SZ6";
    static style = /*#__PURE__*/ addComponentStyle(css `.a{.b{color:red;}}`, "TestNormalStyle");
}
export class TestDynamicStyle extends Component {
    static HydrationHash = "qjKU";
    static style = /*#__PURE__*/ addComponentStyle(() => {
        return css `.a{.b{color:red;}}`;
    }, "TestDynamicStyle");
}
export class TestDynamicStyleWithValues extends Component {
    static HydrationHash = "dRhi";
    static style = /*#__PURE__*/ addComponentStyle(() => {
        return css([".a{color:", ";.b{color:", ";}}"], "red", "green");
    }, "TestDynamicStyleWithValues");
}
export class TestClassNameInterpolated extends Component {
    static HydrationHash = "clA-";
    static style = /*#__PURE__*/ addComponentStyle(() => {
        let type = '';
        let color = '';
        return css([".a.type-", "{.b{background:", ";}}"], type, color);
    }, "TestClassNameInterpolated");
}
export class TestCodesInterpolated extends Component {
    static HydrationHash = "s1PU";
    static style = /*#__PURE__*/ addComponentStyle(() => {
        let code1 = '';
        let code2 = '';
        return css(["", ".a{background:red;}", ""], code1, code2);
    }, "TestCodesInterpolated");
}
css `.a{.b{color:red;}}`;
