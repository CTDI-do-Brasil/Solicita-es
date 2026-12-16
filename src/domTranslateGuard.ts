/**
 * Proteção contra mutações externas no DOM causadas pelo Google Tradutor,
 * Tradutor do Edge ou extensões do navegador.
 *
 * Quando o tradutor envolve nós de texto em tags <font>, o React perde a
 * referência de parentNode esperada e lança DOMException (NotFoundError) em
 * removeChild / insertBefore, derrubando a aplicação inteira para o ErrorBoundary.
 * Ref.: https://github.com/facebook/react/issues/11538
 */
export function installDomTranslateGuard(): void {
  if (typeof window === 'undefined' || typeof Node !== 'function' || !Node.prototype) {
    return;
  }

  const guardFlag = '__nexusDomTranslateGuardInstalled__';
  const win = window as unknown as Record<string, unknown>;
  if (win[guardFlag]) {
    return;
  }
  win[guardFlag] = true;

  const originalRemoveChild = Node.prototype.removeChild;
  Node.prototype.removeChild = function <T extends Node>(child: T): T {
    if (child && child.parentNode !== this) {
      let target: Node = child;
      while (
        target.parentNode &&
        target.parentNode !== this &&
        target.parentNode.nodeName === 'FONT' &&
        target.parentNode.childNodes.length === 1
      ) {
        target = target.parentNode;
      }

      if (target.parentNode === this) {
        originalRemoveChild.call(this, target);
        return child;
      }

      if (typeof console !== 'undefined') {
        console.warn(
          '[Nexus DOM Guard] Ignorando removeChild em nó modificado externamente (ex.: tradutor do navegador).',
          child,
          this
        );
      }
      return child;
    }

    return originalRemoveChild.call(this, child) as T;
  };

  const originalInsertBefore = Node.prototype.insertBefore;
  Node.prototype.insertBefore = function <T extends Node>(
    newNode: T,
    referenceNode: Node | null
  ): T {
    if (referenceNode && referenceNode.parentNode !== this) {
      let ref: Node | null = referenceNode;
      while (
        ref &&
        ref.parentNode &&
        ref.parentNode !== this &&
        ref.parentNode.nodeName === 'FONT'
      ) {
        ref = ref.parentNode;
      }

      if (ref && ref.parentNode === this) {
        return originalInsertBefore.call(this, newNode, ref) as T;
      }

      if (typeof console !== 'undefined') {
        console.warn(
          '[Nexus DOM Guard] Ignorando insertBefore com nó de referência modificado externamente (ex.: tradutor do navegador).',
          referenceNode,
          this
        );
      }
      return newNode;
    }

    return originalInsertBefore.call(this, newNode, referenceNode) as T;
  };
}
