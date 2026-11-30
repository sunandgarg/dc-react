"""Build the original Class 12 design-stream handout used by /ad/design."""

from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import KeepTogether, PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle


OUT = Path(__file__).resolve().parents[1] / "public/assets/design-stream-guide.pdf"
INK = colors.HexColor("#10182d")
BLUE = colors.HexColor("#1634b8")
ORANGE = colors.HexColor("#ee4e19")
PAPER = colors.HexColor("#f7f5f0")
MUTED = colors.HexColor("#465064")

title = ParagraphStyle("title", fontName="Helvetica-Bold", fontSize=34, leading=38, textColor=INK, spaceAfter=18)
sub = ParagraphStyle("sub", fontName="Helvetica", fontSize=14, leading=21, textColor=MUTED)
heading = ParagraphStyle("heading", fontName="Helvetica-Bold", fontSize=20, leading=24, textColor=INK, spaceAfter=10)
body = ParagraphStyle("body", fontName="Helvetica", fontSize=10.5, leading=16, textColor=INK, spaceAfter=8)
small = ParagraphStyle("small", fontName="Helvetica", fontSize=9, leading=13, textColor=MUTED)
label = ParagraphStyle("label", fontName="Helvetica-Bold", fontSize=9, leading=12, textColor=ORANGE, spaceAfter=8)
card_title = ParagraphStyle("cardtitle", fontName="Helvetica-Bold", fontSize=13, leading=17, textColor=BLUE, spaceAfter=4)
card_body = ParagraphStyle("cardbody", fontName="Helvetica", fontSize=9.5, leading=14, textColor=INK)


def p(text, style=body):
    return Paragraph(text, style)


def box(content, background=PAPER):
    table = Table([[content]], colWidths=[177 * mm])
    table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), background),
        ("BOX", (0, 0), (-1, -1), 0.4, colors.HexColor("#dce0e8")),
        ("LEFTPADDING", (0, 0), (-1, -1), 14),
        ("RIGHTPADDING", (0, 0), (-1, -1), 14),
        ("TOPPADDING", (0, 0), (-1, -1), 12),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 12),
    ]))
    return table


def footer(canvas, doc):
    canvas.saveState()
    width, height = A4
    canvas.setStrokeColor(colors.HexColor("#d9deea"))
    canvas.line(17 * mm, 17 * mm, width - 17 * mm, 17 * mm)
    canvas.setFont("Helvetica", 8)
    canvas.setFillColor(MUTED)
    canvas.drawString(17 * mm, 12 * mm, "DekhoCampus | Design stream starter guide | November 2026")
    canvas.drawRightString(width - 17 * mm, 12 * mm, str(doc.page))
    canvas.restoreState()


streams = [
    ("Fashion", "Clothing, textiles, fit and how people express identity.", "Design a three-look capsule for a hot Indian summer. Show sketches, fabric choices and one reason for each choice."),
    ("Interiors", "Rooms, circulation, light, materials and the people using a space.", "Redesign a small study corner. Measure it, draw a floor plan and explain where the light and storage go."),
    ("Game", "Rules, levels, feedback and the feeling of play.", "Create one paper game level with one clear rule. Ask a friend to play without explaining it first; record where they get stuck."),
    ("Communication", "Posters, type, images and messages that need to be understood quickly.", "Make a poster for a real school event in print and phone sizes. Test whether someone can find the date in three seconds."),
    ("Interaction", "Digital journeys, accessibility and making tasks easier.", "Sketch a simpler college application form. Show the steps, a wireframe and what changed after one student tested it."),
]


story = [
    Spacer(1, 20 * mm),
    p("CLASS 12 / B.DES STARTER", label),
    p("Design mein jaana hai.<br/><font color='#1634b8'>Par kaunsi stream?</font>", title),
    p("Five paths. Five small projects. A clearer way to find the work you actually enjoy before choosing a course.", sub),
    Spacer(1, 12 * mm),
    box([
        p("Use this guide in one weekend", heading),
        p("Pick <b>two streams</b> that sound interesting. Try the small project for each. Spend more time making than watching videos about the field."),
        p("For each project, keep three things: your first attempt, feedback from one real person, and the change you made after hearing it."),
        p("At the end, ask: Did I enjoy the research, the making, or the testing? Your answer is more useful than a trendy course name."),
    ]),
    Spacer(1, 13 * mm),
    p("What this guide covers", heading),
    p("Fashion, interiors, game, communication and interaction design. These are starting points, not a complete list of B.Des specialisations. Colleges name and combine them differently."),
    p("The last page explains where UCEED fits, how to use past papers and where to check official eligibility before applying."),
    Spacer(1, 6 * mm),
    p("Your two-stream shortlist", heading),
    box([
        p("Stream 1: ___________________________________________________________", card_body),
        p("Stream 2: ___________________________________________________________", card_body),
        p("The project I want to try first: _________________________________________", card_body),
    ], colors.white),
    PageBreak(),
    p("THE FIVE PATHS", label),
    p("Try a project before picking a label", heading),
]

for name, focus, project in streams:
    story.append(KeepTogether([
        box([
            p(name, card_title),
            p(f"<b>What you work on:</b> {focus}", card_body),
            p(f"<b>Weekend project:</b> {project}", card_body),
        ]),
        Spacer(1, 5 * mm),
    ]))

story.extend([
    PageBreak(),
    p("ENTRANCE EXAMS / OFFICIAL RESOURCES", label),
    p("Where UCEED fits", heading),
    p("UCEED is one entrance route for undergraduate design. It is <b>not</b> the admission test for every design college or every specialisation. NID DAT, NIFTEE and individual institutes have separate processes."),
    box([
        p("UCEED 2027 at a glance", card_title),
        p("IIT Bombay lists a three-hour, 300-mark paper: computer-based Part A (200 marks) and drawing/design-aptitude Part B (100 marks). Both parts are compulsory. Read the current brochure for the detailed rules.", card_body),
    ]),
    Spacer(1, 6 * mm),
    p("A useful way to practise", heading),
    p("<b>First paper:</b> attempt the 2026 paper without a timer. Mark topics you have not seen before. <b>Second paper:</b> use the 2025 paper with a three-hour timer and include Part B. <b>Third paper:</b> retry weak question types from 2024. Review the official answer keys, but judge Part B by how clearly you communicated an idea."),
    p("<b>Eligibility matters:</b> Students from any Class 12 stream may be eligible to sit UCEED 2027, but B.Des admission subject rules differ by institute. For example, some participating institutes require Physics, Chemistry and Mathematics. Check the official institute-by-institute table before making a shortlist."),
    p("Official links", heading),
    p("<link href='https://www.uceed.iitb.ac.in/2027/downloads.html' color='#1634b8'><u>UCEED previous papers and answer keys (IIT Bombay)</u></link>"),
    p("<link href='https://www.uceed.iitb.ac.in/2027/syllabus.html' color='#1634b8'><u>UCEED 2027 syllabus</u></link>"),
    p("<link href='https://www.uceed.iitb.ac.in/2027/eligibility-admission' color='#1634b8'><u>B.Des admission eligibility by institute</u></link>"),
    p("<link href='https://exams.nta.nic.in/niftee/' color='#1634b8'><u>NIFTEE official portal</u></link>"),
    Spacer(1, 5 * mm),
    p("DekhoCampus is an independent guidance site. This handout is not an IIT Bombay paper, a guarantee of admission or a substitute for the current official brochure. Papers and answer keys remain on IIT Bombay's website.", small),
])

doc = SimpleDocTemplate(str(OUT), pagesize=A4, leftMargin=17 * mm, rightMargin=17 * mm, topMargin=18 * mm, bottomMargin=24 * mm, title="Design stream starter guide after Class 12", author="DekhoCampus")
doc.build(story, onFirstPage=footer, onLaterPages=footer)
print(OUT)
