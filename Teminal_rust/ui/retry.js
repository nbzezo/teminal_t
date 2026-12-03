(function (root) {
  function createRetry({ attempt, alive, changed, expired = () => {}, schedule = setTimeout, cancel = clearTimeout, now = Date.now }) {
    let timer = null, deadline = null, version = 0, count = 0, started = 0, budget = false, persistent = false, active = false;
    function stop(reason, keepBudget = false) { version++; active = false; if (timer !== null) cancel(timer); if (deadline !== null) cancel(deadline); timer = deadline = null; if (!keepBudget) budget = false; changed(null, reason); }
    function next(token) {
      if (token !== version || !active || !alive()) { if (token === version) stop(); return; }
      const delay = Math.min(30000, 1000 * 2 ** Math.min(count, 5));
      if ((!persistent && count >= 3) || now() + delay - started > 600000) { stop('exhausted', true); return; }
      changed({ attempt: count + 1, delay });
      timer = schedule(async () => {
        timer = null;
        if (token !== version || !active || !alive()) { if (token === version) stop(); return; }
        count++;
        let success = false;
        try { success = await attempt(() => token === version && active && alive()); } catch {}
        if (token !== version) return;
        if (success) stop('connected', true); else next(token);
      }, delay);
    }
    return { stop, get active() { return active; }, start(isPersistent) { if (active) return; stop(undefined, true); active = true; if (!budget) { count = 0; started = now(); budget = true; } persistent = isPersistent; const remaining = 600000 - (now() - started); if (remaining <= 0) { stop('exhausted', true); return; } deadline = schedule(() => { stop('exhausted', true); expired(); }, remaining); next(version); } };
  }
  root.createRetry = createRetry;
  if (typeof module !== 'undefined') module.exports = { createRetry };
})(globalThis);
