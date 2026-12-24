import tailwindcss from "tailwindcss";
import autoprefixer from "autoprefixer";

// The static admissions templates have a separate Tailwind theme. Apply the
// main site's preflight, tokens and utilities only within its two React mounts.
const scopeDirectoryChrome = {
  postcssPlugin: "scope-directory-chrome",
  OnceExit(root, { result }) {
    if (!result.opts.from?.replaceAll("\\", "/").endsWith("/admissions/site.css")) return;
    const keyframes = new Set();
    root.walkAtRules(/^(?:-webkit-)?keyframes$/, frame => {
      keyframes.add(frame.params);
      frame.params = `lp-site-${frame.params}`;
    });
    root.walkDecls(/^(?:-webkit-)?animation(?:-name)?$/, declaration => {
      declaration.value = declaration.value.replace(/(^|[\s,(])([\w-]+)(?=[\s,)]|$)/g,
        (match, prefix, name) => keyframes.has(name) ? `${prefix}lp-site-${name}` : match);
    });
    const documentElement = /^(?::root|:host|html|body)(?![\w-])/;
    root.walkRules(rule => {
      if (rule.parent.type === "atrule" && rule.parent.name.endsWith("keyframes")) return;
      rule.selectors = rule.selectors.map(selector => {
        return documentElement.test(selector)
          ? selector.replace(documentElement, ".lp-site")
          : `.lp-site ${selector}`;
      });
    });
  },
};

export default { plugins: [tailwindcss(), autoprefixer(), scopeDirectoryChrome] };
