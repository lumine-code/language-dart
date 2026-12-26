const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { Point } = require("lumine");

const HIGHLIGHTS_PATH = path.join(__dirname, "../..", "grammars", "dart-highlights.scm");

describe("Dart Tree-sitter highlights", () => {
  let editor;

  beforeEach(async () => {
    await lumine.packages.activatePackage("language-dart");
  });

  afterEach(() => editor?.destroy());

  async function setUp(text) {
    editor = await lumine.workspace.open("types.dart");
    editor.setText(text);
    await editor.getBuffer().languageMode.ready;
    await editor.getBuffer().languageMode.atTransactionEnd();
  }

  async function rawCaptures(startRow, endRow) {
    const query = await editor.getGrammar().getQuery("highlightsQuery");
    const root = editor.getSyntaxNodeAtBufferPosition([0, 0], (node) => !node.parent);
    return query.captures(root, {
      startPosition: new Point(startRow, 0),
      endPosition: new Point(endRow, 0),
    });
  }

  function expectLocalTile(captures) {
    assert.ok(captures.length <= 24);
    assert.equal(
      captures.every(
        (capture) =>
          capture.node.startPosition.row >= 3000 && capture.node.startPosition.row < 3006,
      ),
      true,
    );
  }

  it("keeps type arguments and parameters scoped with leaf delimiters", async () => {
    await setUp("class Box<T> {}\nBox<T> value;");

    const scopesAt = (row, text) => {
      const column = editor.lineTextForBufferRow(row).indexOf(text);
      return editor.scopeDescriptorForBufferPosition([row, column]).getScopesArray();
    };
    assert.ok(
      scopesAt(0, "<").includes("punctuation.definition.type-parameters.begin.bracket.angle.dart"),
    );
    assert.ok(
      scopesAt(0, ">").includes("punctuation.definition.type-parameters.end.bracket.angle.dart"),
    );
    assert.ok(
      scopesAt(1, "<").includes("punctuation.definition.type-arguments.begin.bracket.angle.dart"),
    );
    assert.ok(
      scopesAt(1, ">").includes("punctuation.definition.type-arguments.end.bracket.angle.dart"),
    );
  });

  it("keeps function-call heuristics rooted on the called identifier", async () => {
    await setUp(
      [
        "void main() {",
        "  functionCall();",
        "  object.method();",
        "  object.property.method();",
        "}",
      ].join("\n"),
    );
    const scopesAt = (row, text, occurrence = 0) => {
      const line = editor.lineTextForBufferRow(row);
      let column = -1;
      for (let index = 0; index <= occurrence; index++) column = line.indexOf(text, column + 1);
      return editor.scopeDescriptorForBufferPosition([row, column]).getScopesArray();
    };
    assert.ok(scopesAt(1, "functionCall").includes("entity.name.function.dart"));
    assert.ok(scopesAt(2, "method").includes("entity.name.function.dart"));
    assert.ok(!scopesAt(3, "property").includes("entity.name.function.dart"));
    assert.ok(scopesAt(3, "method").includes("entity.name.function.dart"));

    const query = fs.readFileSync(HIGHLIGHTS_PATH, "utf8");
    assert.doesNotMatch(query, /\)\s*\.\s*\(selector/);
    assert.doesNotMatch(query, /\)\s*\(selector\s+\(argument_part/);
    assert.ok(
      query.includes('(#is? test.typeAt "nextNamedSibling.firstNamedChild argument_part")'),
    );
  });

  it("keeps large type parents leaf-rooted and tile captures local", async () => {
    const parameters = ["class Box<"];
    for (let index = 0; index < 6000; index++) {
      parameters.push(`  Type${index}${index < 5999 ? "," : ""}`);
    }
    parameters.push("> {}");
    await setUp(parameters.join("\r\n"));
    expectLocalTile(await rawCaptures(3000, 3006));

    const argumentsSource = ["Box<"];
    for (let index = 0; index < 6000; index++) {
      argumentsSource.push(`  Type${index}${index < 5999 ? "," : ""}`);
    }
    argumentsSource.push("> value;");
    editor.setText(argumentsSource.join("\r\n"));
    await editor.getBuffer().languageMode.atTransactionEnd();
    expectLocalTile(await rawCaptures(3000, 3006));

    const query = fs.readFileSync(HIGHLIGHTS_PATH, "utf8");
    assert.ok(query.includes("(#is? test.childOfType type_arguments)"));
    assert.ok(query.includes("(#is? test.childOfType type_parameters)"));
    assert.doesNotMatch(query, /\((?:type_arguments|type_parameters)\s+"[<>]"/);
  });

  it("keeps object and record pattern fields local", async () => {
    await setUp(
      [
        "void main() {",
        "  for (var Record(field: value) in values) {}",
        "  var (name: item) = record;",
        "}",
      ].join("\n"),
    );
    const scopesAt = (row, text) => {
      const column = editor.lineTextForBufferRow(row).indexOf(text);
      return editor.scopeDescriptorForBufferPosition([row, column]).getScopesArray();
    };
    assert.ok(scopesAt(1, "field").includes("variable.other.member.dart"));
    assert.ok(scopesAt(2, "name").includes("variable.other.member.dart"));

    const objectLines = ["void main() {", "  for (var Record("];
    for (let index = 0; index < 6000; index++) {
      objectLines.push(`    field_${index}: value_${index},`);
    }
    objectLines.push("  ) in values) {}", "}");
    await setUp(objectLines.join("\r\n"));
    let root = editor.getSyntaxNodeAtBufferPosition([0, 0], (node) => !node.parent);
    assert.equal(root.hasError, false);
    let captures = await rawCaptures(3000, 3006);
    assert.ok(captures.length <= 64);
    assert.equal(
      captures
        .filter(({ name }) => name === "variable.other.member.dart")
        .every(({ node }) => node.startPosition.row >= 3000 && node.startPosition.row < 3006),
      true,
    );

    const recordLines = ["void main() {", "  var ("];
    for (let index = 0; index < 6000; index++) {
      recordLines.push(`    field_${index}: value_${index},`);
    }
    recordLines.push("  ) = record;", "}");
    editor.setText(recordLines.join("\r\n"));
    await editor.getBuffer().languageMode.atTransactionEnd();
    root = editor.getSyntaxNodeAtBufferPosition([0, 0], (node) => !node.parent);
    assert.equal(root.hasError, false);
    captures = await rawCaptures(3000, 3006);
    assert.ok(captures.length <= 64);
    assert.equal(
      captures
        .filter(({ name }) => name === "variable.other.member.dart")
        .every(({ node }) => node.startPosition.row >= 3000 && node.startPosition.row < 3006),
      true,
    );

    const query = fs.readFileSync(HIGHLIGHTS_PATH, "utf8");
    assert.doesNotMatch(query, /\((?:object_pattern|record_pattern)\s+\(identifier\)/);
    assert.ok(query.includes('(#is? test.childOfType "object_pattern record_pattern")'));
  });
});
