// One way to the Popcorn for both JavaScript clients. It has few HTTP workers and the Wi-Fi may drop a request.
function getJson(url, retry = true) {
  return new Promise((resolve, reject) => {
    const r = new XMLHttpRequest();
    const fail = () => reject(Error(ui.text('thePopcornIsNotResponding')));
    const again = () => (retry ? setTimeout(() => getJson(url, false).then(resolve, reject), 700) : fail());
    r.open('GET', url);
    r.timeout = 12000;
    r.ontimeout = fail;
    r.onerror = again;
    r.onload = () => {
      if (r.status === 503) return again();
      try {
        if (r.status !== 200) throw Error('HTTP ' + r.status);
        resolve(JSON.parse(r.responseText));
      } catch (e) {
        reject(e);
      }
    };
    r.send();
  });
}
// At most three covers load at once, which leaves room for playback and navigation.
const pictures = (() => {
  const waiting = [], loading = new Set();
  let timer;
  function start(job) {
    const { img, url } = job;
    const timeout = setTimeout(() => job.end(false), 11000);
    job.end = (ok) => {
      if (!loading.delete(job)) return;
      clearTimeout(timeout);
      img.onload = img.onerror = null;
      if (!ok) img.removeAttribute('src');
      if (ok || job.again || !job.holder.isConnected) job.done(ok);
      else {
        job.again = true;
        waiting.push(job);
      }
      plan();
    };
    loading.add(job);
    img.onload = () => job.end(true);
    img.onerror = () => job.end(false);
    img.src = url;
  }
  function pump() {
    timer = null;
    // A cover that has left the page must not hold up the visible ones.
    for (const job of Array.from(loading)) if (!job.holder.isConnected) job.end(false);
    while (loading.size < 3 && waiting.length) {
      const job = waiting.shift();
      if (job.holder.isConnected) start(job);
    }
  }
  // The caller may still be building the page, so look at it afterwards.
  function plan() {
    if (!timer) timer = setTimeout(pump, 0);
  }
  return {
    // done(ok) runs once. holder is the element that must stay on the page.
    add(img, url, holder, done, first) {
      waiting[first ? 'unshift' : 'push']({ img, url, holder, done });
      plan();
    },
  };
})();
