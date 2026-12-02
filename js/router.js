export class Router {
  constructor(routes, onRouteResolved, onNotFound) {
    this.routes = routes;
    this.onRouteResolved = onRouteResolved;
    this.onNotFound = onNotFound;
    this.historyStack = [];
    this.currentHash = null;
  }

  start() {
    window.addEventListener('hashchange', () => this.resolve());
    this.resolve();
  }

  navigate(hash) {
    const target = hash.startsWith('#') ? hash : `#${hash}`;
    if (window.location.hash === target) {
      this.resolve();
    } else {
      window.location.hash = target;
    }
  }

  goBack(fallbackHash = '#dashboard') {
    if (this.historyStack.length > 1) {
      this.historyStack.pop();
      const prev = this.historyStack.pop();
      this.navigate(prev || fallbackHash);
    } else {
      this.navigate(fallbackHash);
    }
  }

  parseHash(hashStr) {
    const clean = (hashStr || '#dashboard').replace(/^#\/?/, '') || 'dashboard';
    const [pathPart] = clean.split('?');
    const segments = pathPart.split('/').filter(Boolean);

    for (const route of this.routes) {
      const rSegs = route.path.split('/').filter(Boolean);
      if (rSegs.length !== segments.length) continue;

      const params = {};
      let matched = true;
      for (let i = 0; i < rSegs.length; i++) {
        if (rSegs[i].startsWith(':')) {
          params[rSegs[i].slice(1)] = segments[i];
        } else if (rSegs[i] !== segments[i]) {
          matched = false;
          break;
        }
      }

      if (matched) {
        return { route, params, hash: `#${pathPart}` };
      }
    }

    return null;
  }

  resolve() {
    const rawHash = window.location.hash || '#dashboard';
    const parsed = this.parseHash(rawHash);

    if (this.currentHash && this.currentHash !== rawHash) {
      this.historyStack.push(this.currentHash);
    }
    this.currentHash = rawHash;
    window.scrollTo({ top: 0, behavior: 'instant' });

    if (!parsed) {
      document.title = 'Ruta no encontrada — Control Vehicular';
      this.onNotFound(rawHash);
      return;
    }

    document.title = `${parsed.route.title} — Control Vehicular`;
    this.onRouteResolved({
      name: parsed.route.name,
      params: parsed.params,
      hash: parsed.hash
    });
  }
}