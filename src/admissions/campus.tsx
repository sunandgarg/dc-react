import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { AuthProvider } from "@/hooks/useAuth";
import { AdmissionsMeasurement } from "./Measurement";
import "./site.css";

createRoot(document.getElementById("lp-measurement")!).render(
  <AuthProvider><BrowserRouter><AdmissionsMeasurement /></BrowserRouter></AuthProvider>,
);
