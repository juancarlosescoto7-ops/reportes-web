type ExpansionNode = {
  id: string;
  level: string;
  children?: Map<string, ExpansionNode>;
};

export function getNodePathKey(node: ExpansionNode, parentPathKey = "") {
  const part = `${node.level}:${node.id}`;
  return parentPathKey ? `${parentPathKey}/${part}` : part;
}

export function buildTreeOpenState(tree: Map<string, ExpansionNode>, open: boolean) {
  const state: Record<string, boolean> = {};

  function visit(nodes: Map<string, ExpansionNode>, parentPathKey = "") {
    for (const node of nodes.values()) {
      const pathKey = getNodePathKey(node, parentPathKey);
      if (node.children?.size) {
        state[pathKey] = open;
        visit(node.children, pathKey);
      }
    }
  }

  visit(tree);
  return state;
}
