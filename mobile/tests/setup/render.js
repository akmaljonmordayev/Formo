/**
 * Test uchun yengil React renderer:
 * 1) `render(element)` — oddiy/sof komponentlarni (Shirt, JerseyPreview) daraxtga yoyadi.
 * 2) `mount(renderFn)` — useState/useEffect/useMemo/useCallback/useRef/useContext bilan
 *    interaktiv ekran va hooklarni ishlatadi (press, changeText, effect flush).
 */
const React = require('react');

const internals = React.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
const REACT_CONTEXT_TYPE = Symbol.for('react.context');
const REACT_PROVIDER_TYPE = Symbol.for('react.provider');

function render(element) {
  let counter = 0;
  const dispatcher = { useId: () => `:t${counter++}:` };
  const expand = (node) => {
    if (node == null || typeof node === 'boolean') return [];
    if (Array.isArray(node)) return node.flatMap(expand);
    if (typeof node !== 'object') return [String(node)];
    if (node.type === React.Fragment) return expand(node.props.children);
    const { type, props } = node;
    if (typeof type === 'function' && !type.displayName) {
      const previous = internals.H;
      internals.H = dispatcher;
      try {
        return expand(type(props));
      } finally {
        internals.H = previous;
      }
    }
    const { children, ...rest } = props || {};
    return [{ type: type.displayName || String(type), props: rest, children: expand(children) }];
  };
  return expand(element);
}

const depsChanged = (prev, next) => !prev || !next || prev.length !== next.length || next.some((v, i) => !Object.is(v, prev[i]));

function mount(renderFn) {
  const instances = new Map();
  let tree = [];
  let pendingEffects = [];
  let dirty = false;

  const pass = () => {
    dirty = false;
    pendingEffects = [];
    const seen = new Set();

    const expand = (node, path) => {
      if (node == null || typeof node === 'boolean') return [];
      if (Array.isArray(node)) return node.flatMap((child, i) => expand(child, `${path}[${i}]`));
      if (typeof node !== 'object') return [String(node)];
      if (node.type === React.Fragment) return expand(node.props.children, `${path}.F`);

      const { type, props } = node;
      // React 19 Context (<Ctx value={...}>) yoki Provider (<Ctx.Provider value={...}>)
      const ctx =
        type?.$$typeof === REACT_CONTEXT_TYPE
          ? type
          : type?.$$typeof === REACT_PROVIDER_TYPE
            ? type._context
            : null;
      if (ctx) {
        const prev = ctx._currentValue;
        ctx._currentValue = props.value;
        try {
          return expand(props.children, `${path}.P`);
        } finally {
          ctx._currentValue = prev;
        }
      }

      if (type && type.displayName === 'Modal' && !props?.visible) return [];

      // forwardRef ({ $$typeof: react.forward_ref, render })
      const compFn =
        typeof type === 'function' && !type.displayName
          ? type
          : typeof type?.render === 'function'
            ? (p) => type.render(p, null)
            : null;

      if (compFn) {
        const key = `${path}:${compFn.name || 'fn'}`;
        seen.add(key);
        let inst = instances.get(key);
        if (!inst) {
          inst = { hooks: [], cleanups: new Map() };
          instances.set(key, inst);
        }
        let cursor = 0;
        let idCounter = 0;
        const schedule = () => { dirty = true; };
        const dispatcher = {
          useState: (init) => {
            const idx = cursor++;
            if (!(idx in inst.hooks)) inst.hooks[idx] = typeof init === 'function' ? init() : init;
            const set = (next) => {
              const value = typeof next === 'function' ? next(inst.hooks[idx]) : next;
              if (!Object.is(value, inst.hooks[idx])) {
                inst.hooks[idx] = value;
                schedule();
              }
            };
            return [inst.hooks[idx], set];
          },
          useReducer: (reducer, init) => {
            const idx = cursor++;
            if (!(idx in inst.hooks)) inst.hooks[idx] = init;
            return [inst.hooks[idx], (action) => { inst.hooks[idx] = reducer(inst.hooks[idx], action); schedule(); }];
          },
          useRef: (init) => {
            const idx = cursor++;
            if (!(idx in inst.hooks)) inst.hooks[idx] = { current: init };
            return inst.hooks[idx];
          },
          useMemo: (fn, deps) => {
            const idx = cursor++;
            const prev = inst.hooks[idx];
            if (!prev || depsChanged(prev.deps, deps)) inst.hooks[idx] = { value: fn(), deps };
            return inst.hooks[idx].value;
          },
          useCallback: (fn, deps) => {
            const idx = cursor++;
            const prev = inst.hooks[idx];
            if (!prev || depsChanged(prev.deps, deps)) inst.hooks[idx] = { value: fn, deps };
            return inst.hooks[idx].value;
          },
          useEffect: (fn, deps) => {
            const idx = cursor++;
            const prev = inst.hooks[idx];
            if (!prev || depsChanged(prev.deps, deps)) {
              inst.hooks[idx] = { deps };
              pendingEffects.push(() => {
                inst.cleanups.get(idx)?.();
                const cleanup = fn();
                if (typeof cleanup === 'function') inst.cleanups.set(idx, cleanup);
              });
            }
          },
          useContext: (c) => c._currentValue,
          useImperativeHandle: () => {},
          useId: () => `:${key}:${idCounter++}:`,
        };

        const previous = internals.H;
        internals.H = dispatcher;
        let out;
        try {
          out = compFn(props);
        } finally {
          internals.H = previous;
        }
        return expand(out, key);
      }

      const { children, ...rest } = props || {};
      return [{ type: type?.displayName || String(type), props: rest, children: expand(children, `${path}.${type?.displayName || 'n'}`) }];
    };

    tree = expand(renderFn(), 'root');
    for (const [key, inst] of instances) {
      if (!seen.has(key)) {
        for (const fn of inst.cleanups.values()) fn();
        instances.delete(key);
      }
    }
    for (const run of pendingEffects) run();
  };

  const flush = async () => {
    for (let i = 0; i < 10; i++) {
      pass();
      await Promise.resolve();
      if (!dirty) break;
    }
  };

  const unmount = () => {
    for (const inst of instances.values()) {
      for (const fn of inst.cleanups.values()) fn();
    }
    instances.clear();
  };

  pass();
  return {
    get tree() { return tree; },
    flush,
    unmount,
    findAll: (type, predicate) => findAll(tree, type, predicate),
    allText: () => {
      const chunks = [];
      const walk = (nodes) => nodes.forEach((n) => {
        if (typeof n === 'string') chunks.push(n);
        else if (n && typeof n === 'object') walk(n.children);
      });
      walk(tree);
      return chunks.join('\n');
    },
  };
}

/** Daraxtdan `type` bo'yicha tugunlarni qidiradi. */
function findAll(tree, type, predicate = () => true) {
  const out = [];
  const walk = (nodes) => nodes.forEach((n) => {
    if (typeof n !== 'object') return;
    if (n.type === type && predicate(n)) out.push(n);
    walk(n.children);
  });
  walk(Array.isArray(tree) ? tree : [tree]);
  return out;
}

const textOf = (node) => node.children.filter((c) => typeof c === 'string').join('');

module.exports = { render, mount, findAll, textOf };
