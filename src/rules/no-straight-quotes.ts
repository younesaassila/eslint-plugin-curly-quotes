import type { AST } from "vue-eslint-parser"
import type {
  Node as BaseNode,
  JSXText,
  JSXAttribute,
  JSXOpeningElement,
} from "@babel/types" // Only used for JSX types.
import type {
  Node,
  Literal,
  TemplateLiteral,
  BinaryExpression,
  CallExpression,
  NewExpression,
  Property,
} from "estree"
import type { Rule } from "eslint"
import type { RuleOptions } from "../types"
import { ignoreOptionIncludes, parseIgnoreOption } from "../lib/ignoreOptions"
import getConcatenationIndices from "../lib/getConcatenationIndices"
import getIgnoredIndexRanges from "../lib/getIgnoredIndexRanges"
import replaceQuotes from "../lib/replaceQuotes"

const defaultOptions: RuleOptions = {
  "single-opening": "‘",
  "single-closing": "’",
  "double-opening": "“",
  "double-closing": "”",
  "ignored-elements": ["script", "style"],
  "ignored-attributes": ["className", "id", "key", "style"],
  "ignored-function-calls": [
    "document.querySelector",
    "document.querySelectorAll",
    "Error",
    "RegExp",
  ],
  "ignored-object-properties": [],
}

const rule: Rule.RuleModule = {
  meta: {
    type: "suggestion",
    docs: {
      description: "Enforce the use of curly quotes",
    },
    messages: {
      preferCurlyQuotes: "Prefer the use of curly quotes",
    },
    fixable: "code",
    schema: [
      {
        type: "object",
        properties: {
          "single-opening": {
            type: "string",
            description: "Single opening typographic quotation mark",
          },
          "single-closing": {
            type: "string",
            description: "Single closing typographic quotation mark",
          },
          "double-opening": {
            type: "string",
            description: "Double opening typographic quotation mark",
          },
          "double-closing": {
            type: "string",
            description: "Double closing typographic quotation mark",
          },
          "ignored-elements": {
            type: "array",
            items: {
              anyOf: [
                { type: "string" },
                {
                  type: "object",
                  properties: {
                    text: { type: "string" },
                    caseInsensitive: { type: "boolean" },
                    cascades: { type: "boolean" },
                  },
                  required: ["text"],
                  additionalProperties: false,
                },
              ],
            },
            description: "JSX/Vue elements to ignore",
          },
          "ignored-jsx-elements": {
            type: "array",
            items: { type: "string" },
            description: "JSX elements to ignore",
            deprecated: true,
          },
          "ignored-attributes": {
            type: "array",
            items: {
              anyOf: [
                { type: "string" },
                {
                  type: "object",
                  properties: {
                    text: { type: "string" },
                    caseInsensitive: { type: "boolean" },
                    cascades: { type: "boolean" },
                  },
                  required: ["text"],
                  additionalProperties: false,
                },
              ],
            },
            description: "JSX/Vue attributes to ignore",
          },
          "ignored-jsx-attributes": {
            type: "array",
            items: { type: "string" },
            description: "JSX attributes to ignore",
            deprecated: true,
          },
          "ignored-function-calls": {
            type: "array",
            items: {
              anyOf: [
                { type: "string" },
                {
                  type: "object",
                  properties: {
                    text: { type: "string" },
                    caseInsensitive: { type: "boolean" },
                    cascades: { type: "boolean" },
                  },
                  required: ["text"],
                  additionalProperties: false,
                },
              ],
            },
            description: "Function calls to ignore",
          },
          "ignored-object-properties": {
            type: "array",
            items: {
              anyOf: [
                { type: "string" },
                {
                  type: "object",
                  properties: {
                    text: { type: "string" },
                    caseInsensitive: { type: "boolean" },
                    cascades: { type: "boolean" },
                  },
                  required: ["text"],
                  additionalProperties: false,
                },
              ],
            },
            description: "Object properties to ignore",
          },
        },
        additionalProperties: false,
      },
    ],
  },
  create: context => {
    const options: RuleOptions = {
      ...defaultOptions,
      ...(context.options[0] ?? {}),
    }
    // TODO: Remove this in the next major version.
    if (
      options["ignored-jsx-elements"] !== undefined &&
      options["ignored-jsx-elements"].length > 0
    ) {
      options["ignored-elements"] = options["ignored-jsx-elements"]
    }
    if (
      options["ignored-jsx-attributes"] !== undefined &&
      options["ignored-jsx-attributes"].length > 0
    ) {
      options["ignored-attributes"] = options["ignored-jsx-attributes"]
    }

    const elementsToIgnore = parseIgnoreOption(options["ignored-elements"])
    const attributesToIgnore = parseIgnoreOption(options["ignored-attributes"])
    const functionCallsToIgnore = parseIgnoreOption(
      options["ignored-function-calls"]
    )
    const objectPropertiesToIgnore = parseIgnoreOption(
      options["ignored-object-properties"]
    )

    let elementStack: string[] = []
    let attributeStack: string[] = []
    let callStack: string[] = []
    let objectPropertyStack: string[] = []

    function handleNode(
      node: AST.Node | BaseNode | Node,
      textTrimValue: number
    ) {
      // Skip text replacement if the node is inside a JSX/Vue element that should be ignored.
      if (
        elementsToIgnore.length > 0 &&
        elementStack.length > 0 &&
        ignoreOptionIncludes(elementsToIgnore, elementStack)
      ) {
        return
      }

      // Skip text replacement if the node is inside a JSX/Vue attribute that should be ignored.
      if (
        attributesToIgnore.length > 0 &&
        attributeStack.length > 0 &&
        ignoreOptionIncludes(attributesToIgnore, attributeStack)
      ) {
        return
      }

      // Skip text replacement if the node is inside a function call that should be ignored.
      if (
        functionCallsToIgnore.length > 0 &&
        callStack.length > 0 &&
        ignoreOptionIncludes(functionCallsToIgnore, callStack)
      ) {
        return
      }

      // Skip text replacement if the node is inside an object property that should be ignored.
      if (
        objectPropertiesToIgnore.length > 0 &&
        objectPropertyStack.length > 0 &&
        ignoreOptionIncludes(objectPropertiesToIgnore, objectPropertyStack)
      ) {
        return
      }

      const source = context.sourceCode.getText(node as Node)
      if (!/['"]/.test(source)) return
      const indices =
        node.type === "BinaryExpression"
          ? getConcatenationIndices(node as BinaryExpression)
          : undefined
      if (indices === null) return
      const text = indices
        ? indices.map(i => (i === -1 ? "\uFFFC" : source[i])).join("")
        : source
      const ignoredIndexRanges = getIgnoredIndexRanges(node as Node) // e.g. expressions in template literals (`${expression}`)

      // Check if text includes straight quotes.
      const textWithoutIgnoredIndexRanges = text
        .split("")
        .filter((_char, index) => {
          if (ignoredIndexRanges === null) return true
          return ignoredIndexRanges.every(
            range => index < range[0] || range[1] <= index
          )
        })
        .join("")
      const textWithoutDelimiters = textWithoutIgnoredIndexRanges.substring(
        textTrimValue,
        text.length - textTrimValue
      )
      const includesStraightQuotes =
        textWithoutDelimiters.includes("'") ||
        textWithoutDelimiters.includes('"')
      if (!includesStraightQuotes) return

      if (ignoredIndexRanges === null) {
        return context.report({
          node: node as Node,
          messageId: "preferCurlyQuotes",
          // No fix provided to avoid replacing quotes in expressions.
        })
      }

      return context.report({
        node: node as Node,
        messageId: "preferCurlyQuotes",
        fix(fixer) {
          // Both quote types use original offsets, even when a fix removes a
          // backslash or inserts a multi-character quotation mark.
          const fixedText = source.split("")
          const replace = (index: number, value: string) => {
            fixedText[indices ? indices[index] : index] = value
          }
          replaceQuotes(
            text,
            textTrimValue,
            "'",
            options["single-opening"],
            options["single-closing"],
            ignoredIndexRanges,
            replace
          )
          replaceQuotes(
            text,
            textTrimValue,
            '"',
            options["double-opening"],
            options["double-closing"],
            ignoredIndexRanges,
            replace
          )
          return fixer.replaceText(node as Node, fixedText.join(""))
        },
      })
    }

    //#region Visitors

    const vueVisitor = {
      VLiteral: (node: AST.VLiteral) => handleNode(node, 1),
      VText: (node: AST.VText) => handleNode(node, 0),
      VAttribute: (node: AST.VAttribute | AST.VDirective) => {
        if (node.key.type === "VIdentifier") {
          attributeStack.push(node.key.name)
        } else if (
          node.key.type === "VDirectiveKey" && // e.g. v-bind:href
          node.key.argument?.type === "VIdentifier"
        ) {
          attributeStack.push(node.key.argument.name)
        }
      },
      "VAttribute:exit": (node: AST.VAttribute | AST.VDirective) => {
        if (node.key.type === "VIdentifier") {
          attributeStack.pop()
        } else if (
          node.key.type === "VDirectiveKey" &&
          node.key.argument?.type === "VIdentifier"
        ) {
          attributeStack.pop()
        }
      },
      VElement: (node: AST.VElement) => {
        elementStack.push(node.name)
      },
      "VElement:exit": () => {
        elementStack.pop()
      },
    }

    const jsxVisitor = {
      JSXText: (node: JSXText) => handleNode(node, 0),
      JSXAttribute: (node: JSXAttribute) => {
        if (node.name.type === "JSXIdentifier") {
          attributeStack.push(node.name.name)
        } else {
          // JSXNamespacedName (e.g. xlink:href)
          attributeStack.push(
            node.name.namespace.name + ":" + node.name.name.name
          )
        }
      },
      "JSXAttribute:exit": () => {
        attributeStack.pop()
      },
      JSXOpeningElement: (node: JSXOpeningElement) => {
        if (!node.selfClosing) {
          elementStack.push(
            node.name.type === "JSXIdentifier"
              ? node.name.name
              : node.name.type === "JSXMemberExpression"
              ? node.name.property.name
              : // JSXNamespacedName (e.g. xlink:href)
                node.name.namespace.name + ":" + node.name.name.name
          )
        }
      },
      JSXClosingElement: () => {
        elementStack.pop()
      },
    }

    // Let the outermost + handle its operands, but still visit nested code
    // such as a string argument to a function in the expression.
    function inConcatenation(node: Node) {
      const parent = (node as Node & { parent: Node }).parent
      return parent.type === "BinaryExpression" && parent.operator === "+"
    }

    const scriptVisitor = {
      BinaryExpression: (node: BinaryExpression) => {
        if (node.operator === "+" && !inConcatenation(node)) {
          return handleNode(node, 1)
        }
      },
      Literal: (node: Literal) => {
        if (typeof node.value === "string" && inConcatenation(node)) return
        if (
          "regex" in node &&
          ignoreOptionIncludes(functionCallsToIgnore, "RegExp")
        ) {
          return
        }
        return handleNode(node, 1)
      },
      TemplateLiteral: (node: TemplateLiteral) => {
        const parent = (node as unknown as { parent: Node }).parent
        const hasTag =
          parent.type === "TaggedTemplateExpression" && node === parent.quasi
        if (hasTag || inConcatenation(node)) return
        return handleNode(node, 1)
      },
      CallExpression: (node: CallExpression) => {
        if (node.callee.type === "Identifier") {
          callStack.push(node.callee.name)
        } else if (node.callee.type === "MemberExpression") {
          let propertyNames = []
          let currentNode: AST.Node | BaseNode | Node = node.callee
          while (
            currentNode.type === "MemberExpression" &&
            currentNode.property.type === "Identifier"
          ) {
            propertyNames.push(currentNode.property.name)
            currentNode = currentNode.object
          }
          if (currentNode.type === "Identifier") {
            propertyNames.push(currentNode.name)
          }
          if (propertyNames.length > 0) {
            callStack.push(propertyNames.reverse().join("."))
          }
        }
      },
      "CallExpression:exit": (node: CallExpression) => {
        if (node.callee.type === "Identifier") {
          callStack.pop()
        } else if (
          node.callee.type === "MemberExpression" &&
          node.callee.property.type === "Identifier" // Check that the while loop above ran at least once.
        ) {
          callStack.pop()
        }
      },
      NewExpression: (node: NewExpression) => {
        if (node.callee.type === "Identifier") {
          callStack.push(node.callee.name)
        }
      },
      "NewExpression:exit": (node: NewExpression) => {
        if (node.callee.type === "Identifier") {
          callStack.pop()
        }
      },
      Property: (node: Property) => {
        if ("name" in node.key && node.key.name) {
          objectPropertyStack.push(node.key.name)
        } else if ("value" in node.key && node.key.value) {
          objectPropertyStack.push(node.key.value.toString())
        }
      },
      "Property:exit": (node: Property) => {
        if ("name" in node.key && node.key.name) {
          objectPropertyStack.pop()
        } else if ("value" in node.key && node.key.value) {
          objectPropertyStack.pop()
        }
      },
    }

    //#endregion

    // Vue.js
    if (context.sourceCode.parserServices?.defineTemplateBodyVisitor) {
      return context.sourceCode.parserServices.defineTemplateBodyVisitor(
        // Event handlers for <template>.
        {
          ...scriptVisitor,
          ...vueVisitor,
        },
        // Event handlers for <script> or scripts.
        {
          ...scriptVisitor,
          ...jsxVisitor,
        }
      )
    }

    return {
      ...scriptVisitor,
      ...jsxVisitor,
    }
  },
}

export default rule
