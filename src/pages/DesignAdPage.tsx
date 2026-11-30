import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { LeadGateDialog } from "@/components/LeadGateDialog";
import { useSEO } from "@/hooks/useSEO";
import { hasCapturedLead, LEAD_SESSION_EVENT } from "@/lib/leadSession";
import { trackEvent } from "@/lib/analytics";

const papers = Array.from({ length: 12 }, (_, index) => 2026 - index).map((year) => ({
  year,
  url: `https://www.uceed.iitb.ac.in/2026/assets/downloads/qps/UCEED${year >= 2023 ? "_" : ""}${year}_Question_Paper.pdf`,
  keyUrl: `https://www.uceed.iitb.ac.in/2026/assets/downloads/qps/UCEED${year}_Answer_Key.pdf`,
  brandedUrl: `https://aws-origin.dekhocampus.com/storage/v1/object/public/study-material/uceed/2015-2026/DekhoCampus_UCEED_${year}_Paper_and_Answer_Key.pdf`,
}));
const downloads = "https://www.uceed.iitb.ac.in/2026/downloads.html";

const streams = [
  { name: "Fashion", question: "Do you notice what people wear and why?", project: "Design a jacket pocket that keeps a phone secure when its wearer bends." },
  { name: "Interiors", question: "Do you keep rethinking how a room could work?", project: "Plan a six-seat visitor lounge with charging and a clear route to the door." },
  { name: "Game", question: "Do you enjoy inventing rules and worlds?", project: "Build a paper game level with a quick finish and an optional reward." },
  { name: "Communication", question: "Do you care whether a message is understood?", project: "Make two open mic posters and test what a passer-by remembers." },
  { name: "Interaction", question: "Do confusing apps make you want to fix them?", project: "Sketch three event-app screens, then test how someone saves and finds an event." },
];

export default function DesignAdPage() {
  const [leadOpen, setLeadOpen] = useState(false);
  const [bundleOpen, setBundleOpen] = useState(false);
  const [unlocked, setUnlocked] = useState(() => hasCapturedLead());
  const [selectedYear, setSelectedYear] = useState(2026);
  const selectedPaper = papers.find((paper) => paper.year === selectedYear) ?? papers[0];

  useEffect(() => {
    const onLeadSaved = () => setUnlocked(true);
    window.addEventListener(LEAD_SESSION_EVENT, onLeadSaved);
    return () => window.removeEventListener(LEAD_SESSION_EVENT, onLeadSaved);
  }, []);

  useSEO({
    title: "B.Des After Class 12: Free Design Stream Guide and UCEED Papers",
    exactTitle: true,
    description: "Explore five design streams, try a project in each, and get a free DekhoCampus guide with UCEED previous papers and final answer keys.",
    canonical: "/ad/design",
    robots: "noindex, follow, noarchive",
  });

  const showResources = () => {
    setUnlocked(true);
    setLeadOpen(false);
    document.getElementById("uceed-papers")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const requestResources = (cta: string) => {
    trackEvent("cta_click", { page: "design", cta });
    if (hasCapturedLead()) showResources();
    else setLeadOpen(true);
  };

  return <div className="min-h-screen bg-[#fffaf6] text-slate-950">
    <Navbar />
    <main id="main-content" className="pb-20 sm:pb-0">
      <section className="border-b border-[#f0e2db] bg-[radial-gradient(circle_at_80%_10%,#ffe8d9_0,transparent_36%),linear-gradient(180deg,#fff9f2_0%,#fffdfb_100%)]">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-8 sm:px-6 sm:py-12 lg:grid-cols-[0.9fr_1.1fr] lg:items-center lg:gap-12">
          <div>
            <p className="inline-flex rounded-full bg-[#ff2b29] px-4 py-1.5 text-sm font-extrabold uppercase tracking-wide text-white">Bachelor of Design after Class 12</p>
            <h1 className="mt-6 max-w-2xl text-4xl font-black leading-[1.08] tracking-tight sm:text-5xl lg:text-6xl">B.Des after Class 12: <span className="text-[#1237c4]">which stream fits you?</span></h1>
            <p className="mt-5 max-w-xl text-base leading-7 text-slate-700 sm:text-lg">Fashion, interiors, games, communication or interaction? Try a real project from each path before you decide. Get our free stream guide and UCEED previous papers in one place.</p>
            <div className="mt-7 flex flex-wrap gap-3">
              <button type="button" onClick={() => requestResources("hero_download")} className="min-h-12 rounded-xl bg-[#f12227] px-6 py-3 text-base font-bold text-white shadow-lg shadow-red-200 transition hover:bg-[#d7191f] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600">Get guide + UCEED papers</button>
              <a href="#design-streams" className="inline-flex min-h-12 items-center rounded-xl border border-slate-300 bg-white px-5 py-3 text-base font-semibold text-slate-900 transition hover:border-[#1237c4] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700">Explore five streams</a>
            </div>
            <p className="mt-4 text-sm leading-6 text-slate-600">Free DekhoCampus guide. UCEED papers and final keys sourced from IIT Bombay.</p>
          </div>
          <section id="uceed-papers" className="scroll-mt-16 rounded-2xl border border-[#ead9ce] bg-white p-4 shadow-sm sm:p-6 lg:col-span-2 lg:row-start-2" aria-labelledby="uceed-papers-heading">
            <div className="mx-auto max-w-7xl">
              <p className="text-sm font-extrabold uppercase tracking-wider text-[#e23a14]">Previous years</p>
              <h2 id="uceed-papers-heading" className="mt-2 text-2xl font-black tracking-tight sm:text-4xl">UCEED papers and answer keys, 2015 to 2026</h2>
              <p className="mt-3 max-w-3xl text-base leading-7 text-slate-600">Choose a year for IIT Bombay's paper and final key in one PDF. Yearly downloads need your details once; the complete ZIP needs mobile OTP.</p>
              <button type="button" onClick={() => { trackEvent("cta_click", { page: "design", cta: "all_uceed_papers_zip" }); setBundleOpen(true); }} className="mt-6 inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-[#1237c4] px-6 py-3 text-center text-base font-bold text-white hover:bg-[#0d2b9f] sm:w-auto">Download all 12 years + answer keys (ZIP)</button>
              <div aria-label="Choose a UCEED year" className="mt-7 flex snap-x gap-2 overflow-x-auto pb-3 sm:flex-wrap">
                {papers.map(({ year }) => <button key={year} type="button" aria-pressed={selectedYear === year} onClick={() => setSelectedYear(year)} className={`min-h-12 min-w-20 snap-start rounded-xl border px-4 py-2 text-base font-extrabold transition ${selectedYear === year ? "border-[#1237c4] bg-[#1237c4] text-white" : "border-blue-200 bg-white text-blue-900 hover:border-blue-500"}`}>{year}</button>)}
              </div>
              <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
                <div className="flex flex-wrap items-center justify-between gap-3"><h3 className="text-2xl font-black">UCEED {selectedYear}</h3><span className="rounded-full bg-orange-50 px-3 py-1 text-sm font-bold text-orange-800">Paper + final key</span></div>
                {unlocked ? <div className="mt-5 grid gap-3 sm:grid-cols-2">
                  <a href={selectedPaper.brandedUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-12 items-center justify-center rounded-xl bg-[#1237c4] px-5 py-3 text-center font-bold text-white hover:bg-[#0d2b9f]">Download {selectedYear} paper + key PDF</a>
                  <div className="flex flex-wrap items-center justify-center gap-4 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-bold text-blue-900"><a href={selectedPaper.url} target="_blank" rel="noopener noreferrer" className="underline">Original paper</a><a href={selectedPaper.keyUrl} target="_blank" rel="noopener noreferrer" className="underline">Original final key</a></div>
                </div> : <button type="button" onClick={() => requestResources(`paper_${selectedYear}`)} className="mt-5 min-h-12 rounded-xl bg-[#f12227] px-6 py-3 font-bold text-white hover:bg-[#d7191f]">Get {selectedYear} paper and key</button>}
                <p className="mt-4 text-sm leading-6 text-slate-600">The original paper and key are IIT Bombay's. DekhoCampus adds a cover and study footer without changing the questions. Answer keys cover the objective part; drawing and design responses require subjective evaluation.</p>
                <a href={downloads} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-sm font-semibold text-blue-800 underline">View the complete official downloads page</a>
              </div>
            </div>
          </section>

          <figure className="overflow-hidden rounded-[1.75rem] lg:col-start-2 lg:row-start-1 border border-[#ead9ce] bg-white shadow-xl shadow-[#b8693e]/10">
            <button type="button" onClick={() => requestResources("creative_download")} aria-label="Get the free guide and UCEED papers shown in the design poster" className="block w-full focus-visible:outline focus-visible:outline-4 focus-visible:outline-offset-4 focus-visible:outline-blue-700">
              <img src="/assets/design-streams-ad-creative.webp" alt="Bachelor of Design stream guide showing fashion, interiors, game, communication and interaction design, with free UCEED previous papers" width="1254" height="1254" loading="eager" className="block h-auto w-full" />
            </button>
          </figure>
        </div>
      </section>

      <section id="design-streams" className="scroll-mt-20 px-4 py-12 sm:px-6 sm:py-16" aria-labelledby="streams-heading">
        <div className="mx-auto max-w-7xl">
          <p className="text-sm font-extrabold uppercase tracking-wider text-[#e23a14]">Start by making something</p>
          <h2 id="streams-heading" className="mt-2 max-w-3xl text-3xl font-black tracking-tight sm:text-4xl">Five streams. Five 15-minute projects.</h2>
          <p className="mt-3 max-w-3xl text-base leading-7 text-slate-600">Course names can feel abstract. These small tasks show what you might actually do in each field.</p>
          <div className="mt-7 grid gap-4 md:grid-cols-2 xl:grid-cols-5">
            {streams.map((stream) => <article key={stream.name} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h3 className="text-xl font-extrabold text-[#1237c4]">{stream.name}</h3>
              <p className="mt-3 text-base font-semibold leading-6 text-slate-900">{stream.question}</p>
              <p className="mt-3 border-t border-slate-100 pt-3 text-sm leading-6 text-slate-600"><strong className="text-slate-900">Try this:</strong> {stream.project}</p>
            </article>)}
          </div>
          <p className="mt-5 text-sm leading-6 text-slate-600">The guide gives you a simple way to compare your two favourite projects. Colleges may use different names for these specialisations.</p>
        </div>
      </section>

      <section id="design-resources" className="scroll-mt-16 bg-[#0e1b44] px-4 py-12 text-white sm:px-6 sm:py-16" aria-labelledby="resources-heading">
        <div className="mx-auto grid max-w-7xl gap-8 lg:grid-cols-[0.9fr_1.1fr] lg:gap-12">
          <div>
            <p className="text-sm font-extrabold uppercase tracking-wider text-orange-300">Free resources</p>
            <h2 id="resources-heading" className="mt-2 text-3xl font-black tracking-tight sm:text-4xl">Your guide and 12 years of UCEED papers</h2>
            <p className="mt-4 text-base leading-7 text-slate-200">Our nine-page workbook helps you try five design paths and compare institutes. Download UCEED question papers and final answer keys from 2015 to 2026, year by year.</p>
            {!unlocked && <button type="button" onClick={() => requestResources("resources_download")} className="mt-6 min-h-12 rounded-xl bg-[#ff4d30] px-6 py-3 text-base font-bold text-white hover:bg-[#e83f25] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-400">Get both free resources</button>}
          </div>
          <div className="rounded-2xl bg-white p-5 text-slate-950 shadow-xl sm:p-7">
            {unlocked ? <>
              <h3 className="text-xl font-extrabold">Your resources are ready</h3>
              <a href="/assets/design-stream-guide.pdf" download className="mt-5 flex min-h-12 items-center justify-between gap-3 rounded-xl bg-[#1237c4] px-5 py-3 text-base font-bold text-white hover:bg-[#0d2b9f]">Download the design stream guide <span aria-hidden="true">PDF</span></a>
              <a href="#uceed-papers" className="mt-5 inline-flex min-h-12 items-center rounded-xl border border-blue-200 bg-blue-50 px-5 py-3 text-base font-bold text-blue-900 hover:border-blue-500">Browse all 12 years of papers and keys</a>
            </> : <>
              <h3 className="text-xl font-extrabold">What you get</h3>
              <ul className="mt-4 space-y-3 text-base leading-6 text-slate-700">
                <li><strong>Design stream guide:</strong> five paths, five starter projects and a shortlist worksheet.</li>
                <li><strong>UCEED papers:</strong> official question papers and answer keys for every year from 2015 to 2026.</li>
              </ul>
              <p className="mt-5 text-sm leading-6 text-slate-600">Share your contact details to open the resource links here. We may also contact you about design course guidance.</p>
            </>}
          </div>
        </div>
      </section>

      <section className="mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:px-6 sm:py-16 lg:grid-cols-2 lg:gap-12" aria-labelledby="uceed-heading">
        <div>
          <p className="text-sm font-extrabold uppercase tracking-wider text-[#e23a14]">Know the route</p>
          <h2 id="uceed-heading" className="mt-2 text-3xl font-black tracking-tight sm:text-4xl">UCEED is one entrance exam, not every design college's exam.</h2>
          <p className="mt-4 text-base leading-7 text-slate-700">IIT Bombay's UCEED 2027 paper has a computer-based Part A and a drawing and design-aptitude Part B. Both are compulsory. NID DAT, NIFTEE and other institutes use their own admission routes.</p>
          <p className="mt-4 text-base leading-7 text-slate-700">Students from any Class 12 stream can meet the exam's stream rule, but B.Des admission subject requirements differ across participating institutes. Check the exact institute before applying.</p>
          <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold text-blue-800">
            <a href="https://www.uceed.iitb.ac.in/2027/question-paper.html" target="_blank" rel="noopener noreferrer" className="underline">Official paper pattern</a>
            <a href="https://www.uceed.iitb.ac.in/2027/eligibility-admission" target="_blank" rel="noopener noreferrer" className="underline">B.Des eligibility by institute</a>
          </div>
        </div>
        <div className="rounded-2xl border border-[#f2d9c9] bg-white p-6 shadow-sm sm:p-8">
          <h3 className="text-xl font-extrabold">How to use the past papers</h3>
          <ol className="mt-5 space-y-5 text-base leading-7 text-slate-700">
            <li><strong className="text-slate-950">Start with 2026:</strong> try it without a timer and mark the question types that feel unfamiliar.</li>
            <li><strong className="text-slate-950">Time yourself on 2025:</strong> include Part B rather than practising only the computer-based questions.</li>
            <li><strong className="text-slate-950">Use 2024 to improve:</strong> redo weak areas, then check IIT Bombay's answer keys.</li>
          </ol>
          <p className="mt-5 border-t border-slate-200 pt-4 text-sm leading-6 text-slate-600">DekhoCampus is an independent guidance site. This page does not submit a UCEED application or guarantee admission.</p>
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-4 pb-12 text-sm text-slate-600 sm:px-6"><Link to="/exams/uceed" className="font-semibold text-blue-800 underline">Explore the UCEED exam on DekhoCampus</Link></div>
    </main>
    <Footer />
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-red-100 bg-white p-2 shadow-2xl sm:hidden"><button type="button" onClick={() => requestResources("mobile_download")} className="min-h-12 w-full rounded-xl bg-[#f12227] px-4 py-3 text-sm font-bold text-white">Get free guide + UCEED papers</button></div>
    <LeadGateDialog open={leadOpen} onOpenChange={setLeadOpen} onSuccess={showResources} forceShow contactOnly fixedCourse="B.Des" interestedExamSlug="uceed" source="design_ad_guide" title="Get the free design guide and UCEED papers" subtitle="Save your details to open the guide, papers and final keys." />
    <LeadGateDialog open={bundleOpen} onOpenChange={setBundleOpen} onSuccess={(_leadId, downloadUrl) => { if (downloadUrl) { setBundleOpen(false); window.location.assign(downloadUrl); } }} otpDownload="uceed-2015-2026" forceShow simple contactOnly fixedCourse="B.Des" interestedExamSlug="uceed" source="design_uceed_bundle" title="Download all 12 years of UCEED papers" subtitle="Verify your mobile once to download the complete ZIP." />
  </div>;
}
