import type { BinaryExpression, Node } from "estree"

/**
 * Map each character in a concatenated string back to its source offset.
 * Adjacent literal contents touch, while each dynamic operand or template
 * interpolation gets one placeholder. Keep a slot for each outer delimiter
 * so quote detection sees the same boundaries as in a template literal.
 */
export default function getConcatenationIndices(node: BinaryExpression) {
  if (!node.range) return null
  const indices = [-1]
  const stack: Node[] = [node]
  while (stack.length) {
    const part = stack.pop()!
    if (part.type === "BinaryExpression" && part.operator === "+") {
      stack.push(part.right, part.left)
    } else if (part.type === "TemplateLiteral") {
      stack.push(...part.quasis.slice().reverse())
    } else if (
      (part.type === "Literal" && typeof part.value === "string") ||
      part.type === "TemplateElement"
    ) {
      if (!part.range) return null
      const interpolation = part.type === "TemplateElement" && !part.tail
      const start = part.range[0] - node.range[0] + 1
      const end = part.range[1] - node.range[0] - (interpolation ? 2 : 1)
      for (let i = start; i < end; i++) indices.push(i)
      if (interpolation) indices.push(-1)
    } else {
      indices.push(-1)
    }
  }
  indices.push(-1)
  return indices
}
