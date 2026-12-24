import { Suspense, lazy } from "react";
import { createPortal } from "react-dom";
import { createRoot } from "react-dom/client";
import { Router, createPath, type Navigator, type To } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { AuthProvider } from "@/hooks/useAuth";
import { AdmissionsMeasurement } from "./Measurement";
import "./site.css";
import "./directory.css";

const FloatingBot = lazy(() => import("@/components/FloatingBot").then(module => ({ default: module.FloatingBot })));

// The directory is a standalone HTML document. Shared router links and search
// results must load the destination document, including when using Back.
const href = (to: To) => typeof to === "string" ? to : createPath(to);
const navigator: Navigator = {
  createHref: href,
  push: to => window.location.assign(href(to)),
  replace: to => window.location.replace(href(to)),
  go: delta => window.history.go(delta),
};

const header = document.getElementById("lp-site-header")!;
const footer = document.getElementById("lp-site-footer")!;
footer.replaceChildren();
createRoot(header).render(
  <QueryClientProvider client={new QueryClient()}>
    <AuthProvider>
      <Router location={window.location} navigator={navigator}>
        <Navbar />
        <AdmissionsMeasurement />
        {createPortal(<Footer />, footer)}
        <Suspense fallback={null}><FloatingBot showLauncher={false} /></Suspense>
      </Router>
    </AuthProvider>
  </QueryClientProvider>,
);
