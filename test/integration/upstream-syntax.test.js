const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
describe("Dart constructor and record grammar regressions", () => {
  let editor;

  beforeEach(async () => {
    await lumine.packages.activatePackage("language-dart");
    editor = await lumine.workspace.open("constructors.dart");
  });

  afterEach(() => editor?.destroy());

  async function parse(text) {
    editor.setText(text);
    assert.equal(await editor.whenGrammarSettled(), true);
    return editor.getSyntaxNodeAtBufferPosition([0, 0], (node) => !node.parent);
  }

  it("parses primary constructors and scopes their named constructor", async () => {
    const root = await parse("class Point.named(final int x, final int y);\n");
    assert.equal(root.hasError, false);
    assert.equal(root.descendantsOfType("primary_constructor").length, 1);
    const column = editor.lineTextForBufferRow(0).indexOf("named");
    assert.ok(
      editor
        .scopeDescriptorForBufferPosition([0, column])
        .getScopesArray()
        .includes("support.type.dart"),
    );
  });

  it("parses concise constructors and reparses an edited primary constructor", async () => {
    const root = await parse("class C { const new(); new named(this.x); }\n");
    assert.equal(root.hasError, false);
    assert.equal(root.descendantsOfType("constant_constructor_signature").length, 1);
    assert.equal(root.descendantsOfType("constructor_signature").length, 1);
    assert.equal(
      root.descendantsOfType("constructor_signature")[0].childForFieldName("name").text,
      "named",
    );

    await parse("class Point(var int x);\n");
    editor.getBuffer().clearUndoStack();
    const column = editor.lineTextForBufferRow(0).indexOf(")");
    editor.setTextInBufferRange(
      [
        [0, column],
        [0, column],
      ],
      ", var int y",
    );
    assert.equal(await editor.whenGrammarSettled(), true);
    assert.equal(
      editor.getSyntaxNodeAtBufferPosition([0, 0], (node) => !node.parent).hasError,
      false,
    );
    editor.undo();
    assert.equal(await editor.whenGrammarSettled(), true);
    assert.equal(editor.getText(), "class Point(var int x);\n");
  });

  it("keeps relational call arguments separate from record type syntax", async () => {
    const root = await parse("void run() { accept(a < (b), c > .zero()); }\n");
    assert.equal(root.hasError, false);
    assert.equal(root.descendantsOfType("record_type").length, 0);
    assert.equal(root.descendantsOfType("relational_expression").length, 2);
  });
});
