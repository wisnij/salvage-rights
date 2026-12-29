// Small helpers for building the interface.

type Child = Node | string | null | false;

interface Properties {
  class?: string;
  onclick?: () => void;
  disabled?: boolean;
  label?: string;
}

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  properties: Properties = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (properties.class !== undefined) {
    node.className = properties.class;
  }
  if (properties.label !== undefined) {
    node.setAttribute("aria-label", properties.label);
  }
  if (node instanceof HTMLButtonElement) {
    node.type = "button";
    node.disabled = properties.disabled ?? false;
  }
  if (properties.onclick !== undefined) {
    node.addEventListener("click", properties.onclick);
  }
  for (const child of children) {
    if (child !== null && child !== false) {
      node.append(child);
    }
  }
  return node;
}

export function svg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attributes: Record<string, string | number> = {},
  ...children: SVGElement[]
): SVGElementTagNameMap[K] {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attributes)) {
    node.setAttribute(name, `${value}`);
  }
  node.append(...children);
  return node;
}

/** Changes text only when needed, because fights update on every frame. */
export function setText(node: HTMLElement, text: string): void {
  if (node.textContent !== text) {
    node.textContent = text;
  }
}

export class Bar {
  readonly root: HTMLElement;
  readonly fill = h("div", { class: "fill" });

  constructor(name: string) {
    this.root = h("div", { class: `bar ${name}` }, this.fill);
  }

  set(fraction: number): void {
    const value = Math.max(0, Math.min(1, fraction));
    this.fill.style.transform = `scaleX(${value.toFixed(3)})`;
  }
}
