"""Build Phase 9.6 Academic Curriculum Expansion, 30 Grammar Lessons, Academic Vocabulary,
and 20 Pronunciation & Fluency Activities.

Writes strictly to courses/academic/*.json while preserving courses/*.json (v1) untouched
so existing learner enrolments and legacy v1 tests remain 100% intact.
"""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[2]
COURSES_V1 = REPO_ROOT / "courses"
OUT_DIR = REPO_ROOT / "courses" / "academic"
DERIVED_ROOT = Path(
    os.environ.get("TEXTBOOK_INTEL_ROOT", "/mnt/data/ielts-atlas/phase9-textbook-intelligence")
)


def _act(
    aid: str,
    title: str,
    skill: str,
    kind: str,
    prompt: str,
    learn: str,
    example: str,
    hint: str,
    explanation: str,
    *,
    options: list[str] | None = None,
    answers: list[str] | None = None,
    audio: str | None = None,
    word: str | None = None,
    practice: str | None = None,
    optional: bool = False,
) -> dict[str, Any]:
    obj: dict[str, Any] = {
        "id": aid,
        "title": title,
        "skill": skill,
        "kind": kind,
        "prompt": prompt,
        "learn": learn,
        "example": example,
        "hint": hint,
        "explanation": explanation,
    }
    if options is not None:
        obj["options"] = options
    if answers is not None:
        obj["answers"] = answers
    if audio is not None:
        obj["audio"] = audio
    if word is not None:
        obj["word"] = word
    if practice is not None:
        obj["practice"] = practice
    if optional:
        obj["optional"] = True
    return obj


def build_grammar_30() -> dict[str, Any]:
    """30 structured Academic IELTS grammar lessons across 6 thematic units (60 activities)."""
    # Each tuple: (slug, title, topic_focus, learn, example, hint, prompt, options, answers, explanation, apply_prompt)
    lessons_by_unit: list[tuple[str, str, list[tuple[Any, ...]]]] = [
        (
            "g-foundations",
            "Sentence Structure & Core Agreement",
            [
                (
                    "clause-structure",
                    "Clause structure & avoiding fragments",
                    "Sentence structure",
                    "Every Academic English sentence requires an independent clause with a subject and a finite verb. Subordinate clauses starting with 'although' or 'because' cannot stand alone.",
                    "Complete: Although funding fell, enrolment rose. (Not: Although funding fell.)",
                    "Check whether the sentence has a main subject + verb outside the 'although' clause.",
                    "Choose the grammatically complete Academic sentence.",
                    [
                        "Although renewable investment increased rapidly in 2024.",
                        "Although renewable investment increased rapidly in 2024, grid storage remained limited.",
                        "Because the rapid growth of urban transit systems across Europe.",
                    ],
                    ["Although renewable investment increased rapidly in 2024, grid storage remained limited."],
                    "The second option joins the subordinate 'although' clause to an independent main clause ('grid storage remained limited').",
                    "Rewrite this fragment into a complete Academic sentence: 'Whereas public transport reduces congestion in major cities.'",
                ),
                (
                    "articles-definite-zero",
                    "Articles: definite, indefinite & zero article",
                    "Articles",
                    "Use zero article for general plural and uncountable nouns ('research shows', 'cities grow'); use 'the' when a noun is specified by a phrase or shared context ('the data in Table 1').",
                    "General: Water is essential. Specific: The water in the reservoir declined.",
                    "Decide whether the noun refers to the concept in general or a specified subset.",
                    "Choose the accurate Academic opening sentence.",
                    [
                        "The education plays a vital role in the economic development.",
                        "Education plays a vital role in economic development.",
                        "An education plays vital role in economic development.",
                    ],
                    ["Education plays a vital role in economic development."],
                    "Abstract uncountable nouns used generally ('education', 'economic development') take zero article; singular countable 'role' takes 'a'.",
                    "Write two sentences about 'pollution': one general (zero article) and one specific (using 'the').",
                ),
                (
                    "subject-verb-agreement",
                    "Subject-verb agreement with complex noun phrases",
                    "Subject-verb agreement",
                    "Match the verb to the head noun of the subject, not to a closer noun inside a prepositional phrase ('The number of graduates has risen'; 'A range of factors influences outcomes').",
                    "The proportion of commuters using trains HAS increased. (Head noun: proportion, singular.)",
                    "Identify the single head noun before 'of'.",
                    "Complete the sentence: The percentage of households owning solar panels ___ doubled since 2018.",
                    ["have", "has", "were"],
                    ["has"],
                    "'The percentage' is singular, so the auxiliary verb must be 'has' despite the plural 'households' and 'panels'.",
                    "Write a Task 1 sentence starting with 'The number of...' followed by a singular verb.",
                ),
                (
                    "present-simple-continuous",
                    "Present simple vs present continuous in Academic contexts",
                    "Tenses",
                    "Use present simple for permanent facts, processes and chart descriptions; use present continuous for ongoing temporary shifts ('Cities are currently expanding').",
                    "Fact: The chart illustrates energy use. Current shift: Many cities are adopting low-emission zones.",
                    "Does the sentence state a permanent chart fact or a temporary ongoing change?",
                    "Complete the Task 1 sentence: Overall, the diagram ___ how rainwater is filtered for domestic use.",
                    ["is illustrating", "illustrates", "has been illustrating"],
                    ["illustrates"],
                    "Describing what a static chart or process diagram shows always uses present simple ('illustrates').",
                    "Write one sentence stating what a chart shows (present simple) and one about a current urban change (present continuous).",
                ),
                (
                    "past-simple-present-perfect",
                    "Past simple vs present perfect for historical data",
                    "Tenses",
                    "Use past simple for finished historical periods ('Between 2000 and 2010, sales rose'); use present perfect for changes starting in the past and continuing to the present ('Since 2015, enrolment has grown').",
                    "Finished: In 2012, output fell. Continuing: Since 2012, output has risen steadily.",
                    "Check whether the time marker ends in the past ('in 2015') or links to now ('since 2015').",
                    "Complete the sentence: Between 1995 and 2005, railway passenger numbers ___ by 18%.",
                    ["have increased", "increased", "increase"],
                    ["increased"],
                    "'Between 1995 and 2005' is a finished past period, requiring past simple ('increased').",
                    "Write one sentence with 'in 2010' (past simple) and one with 'since 2010' (present perfect).",
                ),
            ],
        ),
        (
            "g-verbs-voice",
            "Modals, Passive Voice & Clause Expansion",
            [
                (
                    "past-perfect-sequencing",
                    "Past perfect & sequencing historical events",
                    "Tenses",
                    "Use past perfect ('had + past participle') to mark an earlier benchmark completed before a second past reference point ('By 2010, emissions had peaked').",
                    "By 2005, mobile ownership had overtaken landline use.",
                    "Look for 'By + past year', which signals a state already reached before that year.",
                    "Complete the sentence: By 2020, urban rail ridership ___ its pre-2010 record.",
                    ["had surpassed", "surpasses", "has surpassed"],
                    ["had surpassed"],
                    "'By 2020' (a past deadline) pairs naturally with past perfect ('had surpassed').",
                    "Write a Task 1 data sentence starting with 'By 2015,...' using past perfect.",
                ),
                (
                    "modals-obligation-advice",
                    "Modals of policy, obligation & recommendation",
                    "Modals",
                    "In Writing Task 2 policy arguments, distinguish strong obligation ('must', 'need to') from measured recommendations ('should', 'ought to') and feasibility ('can', 'could').",
                    "Governments should subsidise public transit rather than rely solely on congestion fines.",
                    "Choose the modal expressing a measured policy recommendation without sounding absolute.",
                    "Choose the most appropriate modal for an Academic Task 2 recommendation: Municipalities ___ invest in cycle lanes to lower short car journeys.",
                    ["should", "must have", "might to"],
                    ["should"],
                    "'Should + base verb' expresses a clear, measured policy recommendation. 'Might to' is ungrammatical.",
                    "Write two Task 2 policy sentences: one with 'should' and one with 'could'.",
                ),
                (
                    "modals-deduction-hedging",
                    "Modals of probability & academic caution",
                    "Modals",
                    "Use 'may', 'might', and 'could' to avoid overstating claims in Task 2 essays and Speaking Part 3 ('Higher tariffs may discourage imports').",
                    "Overstated: Remote work will destroy offices. Hedged: Remote work may reduce demand for central offices.",
                    "Select the modal that expresses plausible possibility rather than absolute certainty.",
                    "Choose the accurately hedged Academic claim.",
                    [
                        "Automated tutoring will definitely replace every classroom teacher within two years.",
                        "Automated tutoring could supplement classroom instruction for large cohorts.",
                        "Automated tutoring must replacing human teachers soon.",
                    ],
                    ["Automated tutoring could supplement classroom instruction for large cohorts."],
                    "'Could supplement' expresses a realistic, hedged Academic claim with correct modal syntax.",
                    "Hedge this overstated sentence using 'may' or 'might': 'Social media causes poor grades in all teenagers.'",
                ),
                (
                    "present-passive-process",
                    "Present simple passive for Task 1 processes",
                    "Passive constructions",
                    "In IELTS Writing Task 1 process diagrams, focus on the material or product rather than the worker using 'is/are + past participle' ('The beans are roasted').",
                    "Active: Workers wash the bottles. Passive: The bottles are washed and sorted by colour.",
                    "Match 'is/are' to the singular or plural subject, then add the past participle.",
                    "Complete the process step: Once collected, the glass bottles ___ sorted and crushed into small pieces.",
                    ["are", "is", "be"],
                    ["are"],
                    "'Glass bottles' is plural, requiring 'are + past participle' ('are sorted and crushed').",
                    "Rewrite this active step in the present simple passive: 'Technicians test the water samples in a laboratory.'",
                ),
                (
                    "past-passive-maps",
                    "Past passive & present perfect passive for map changes",
                    "Passive constructions",
                    "Describe map redevelopment between two past years with 'was/were + past participle' ('was demolished'); describe changes from a past year to the present with 'has/have been + past participle'.",
                    "Between 1990 and 2010, the warehouse was converted into a library. Since 2010, a tram line has been added.",
                    "Check whether the map comparison ends in the present ('now / present day').",
                    "Complete the map description: Since 2000, the eastern car park ___ replaced by a pedestrian plaza.",
                    ["has been", "was being", "had"],
                    ["has been"],
                    "'Since 2000' up to the present calls for the present perfect passive ('has been replaced').",
                    "Write one map sentence with 'was converted into' and one with 'has been expanded'.",
                ),
            ],
        ),
        (
            "g-clauses-conditionals",
            "Relative Clauses, Conditionals & Prepositions",
            [
                (
                    "defining-relative-clauses",
                    "Defining relative clauses for precise academic definitions",
                    "Relative clauses",
                    "Defining relative clauses ('who', 'which', 'that', 'where') specify which group or object you mean without commas ('Students who revise regularly retain more vocabulary').",
                    "A subsidy is a public payment that lowers the cost of an essential service.",
                    "Use 'who' for people, 'which/that' for things, and no commas around essential information.",
                    "Complete the defining clause: Cities ___ invest early in drainage systems suffer less flood damage.",
                    ["which", "what", "whom"],
                    ["which"],
                    "'Which' (or 'that') acts as the subject relative pronoun for 'cities'. 'What' cannot follow a noun antecedent.",
                    "Define 'lifelong learning' using a defining relative clause with 'which' or 'that'.",
                ),
                (
                    "non-defining-relative-clauses",
                    "Non-defining relative clauses & sentence-comment 'which'",
                    "Relative clauses",
                    "Non-defining clauses add extra commentary set off by commas and always use 'which' or 'who' (never 'that'). ', which + verb' can comment on an entire preceding clause.",
                    "Commuter numbers fell by 14%, which relieved pressure on peak-hour trains.",
                    "Never use 'that' after a comma in a non-defining relative clause.",
                    "Choose the punctuated non-defining relative clause.",
                    [
                        "Solar costs dropped by 40%, that encouraged rural adoption.",
                        "Solar costs dropped by 40%, which encouraged rural adoption.",
                        "Solar costs dropped by 40% which encouraged rural adoption.",
                    ],
                    ["Solar costs dropped by 40%, which encouraged rural adoption."],
                    "A comma + 'which' refers back to the entire previous clause ('dropped by 40%').",
                    "Extend this sentence with ', which...': 'Public libraries extended their evening hours...'",
                ),
                (
                    "first-second-conditionals",
                    "First & second conditionals in Task 2 arguments",
                    "Conditional sentences",
                    "Use first conditional ('If + present simple, will/may + base') for realistic policy outcomes; use second conditional ('If + past simple, would/could + base') for hypothetical scenarios.",
                    "Realistic: If fares fall, ridership will rise. Hypothetical: If cities banned private cars, air quality would improve.",
                    "Match 'If + past simple' with 'would/could + base verb' (not 'will').",
                    "Complete the hypothetical Task 2 sentence: If universities eliminated tuition fees, more low-income applicants ___ enrol.",
                    ["will", "would", "had"],
                    ["would"],
                    "'Eliminated' (past simple) establishes a second conditional, pairing with 'would + base verb'.",
                    "Write one first-conditional policy sentence and one second-conditional hypothetical sentence.",
                ),
                (
                    "mixed-zero-conditionals",
                    "Zero conditionals & 'unless / provided that' precision",
                    "Conditional sentences",
                    "Use 'unless' (= if not) with an affirmative verb to avoid double negatives, and 'provided that' for explicit policy conditions.",
                    "Emissions will continue to rise unless industries adopt cleaner fuels.",
                    "'Unless' already carries negative meaning, so avoid adding 'not' inside the unless-clause.",
                    "Choose the accurate conditional sentence.",
                    [
                        "Traffic will worsen unless councils do not expand bus routes.",
                        "Traffic will worsen unless councils expand bus routes.",
                        "Traffic worsens unless councils will expand bus routes.",
                    ],
                    ["Traffic will worsen unless councils expand bus routes."],
                    "'Unless + present affirmative' avoids the double negative and avoids 'will' inside the condition clause.",
                    "Rewrite using 'unless': 'If students do not verify their sources, their essays lose credibility.'",
                ),
                (
                    "academic-prepositions",
                    "Prepositions of data, time & dependent collocations",
                    "Prepositions",
                    "In Writing Task 1, distinguish 'rise BY 10%' (amount of change), 'rise TO 60%' (endpoint), 'stand AT 45%' (level), and 'between X and Y' vs 'from X to Y'.",
                    "Output rose from 20 units to 35 units — an increase of 15 units (or 75%).",
                    "Use 'by' for the size of the gap and 'to' for the final figure.",
                    "Complete the data sentence: Between 2010 and 2020, wind generation rose from 12% ___ 29%.",
                    ["by", "to", "at"],
                    ["to"],
                    "'From [start] to [end]' specifies the starting and ending values.",
                    "Write one data sentence using 'from ... to ...' and a second using 'increased by ...'.",
                ),
            ],
        ),
        (
            "g-comparison-complex",
            "Comparatives, Complex Sentences & Cohesion",
            [
                (
                    "comparatives-superlatives",
                    "Comparatives, superlatives & avoiding double forms",
                    "Comparatives",
                    "Use '-er/-est' for one-syllable adjectives and 'more/the most' for longer adjectives. Never combine both ('more higher' or 'most highest' are errors).",
                    "Rail travel was significantly faster and more reliable than regional buses.",
                    "Eliminate double comparatives/superlatives and irregular forms like 'worser'.",
                    "Choose the accurate comparative sentence.",
                    [
                        "The northern region recorded the most highest literacy rate.",
                        "The northern region recorded the highest literacy rate, far exceeding the southern average.",
                        "Living costs became more cheaper after 2019.",
                    ],
                    ["The northern region recorded the highest literacy rate, far exceeding the southern average."],
                    "'Highest' already carries superlative meaning without 'most'.",
                    "Write two comparative sentences comparing two modes of transport using 'significantly more...' and 'far less...'.",
                ),
                (
                    "comparison-modifiers",
                    "Quantifying comparisons: 'twice as ... as' & 'a fraction of'",
                    "Comparatives",
                    "Strengthen Task 1 precision with proportional comparisons: 'twice as high as', 'nearly three times the figure for', 'marginally lower than'.",
                    "Water use in agriculture was nearly three times as high as domestic consumption.",
                    "Match 'as + adjective + as' after 'twice' or 'three times'.",
                    "Complete the comparison: Industrial electricity demand was twice ___ residential demand.",
                    ["higher as", "as high as", "more high than"],
                    ["as high as"],
                    "Multipliers ('twice', 'three times') take 'as + base adjective + as'.",
                    "Write one sentence using 'nearly twice as ... as' to compare two categories.",
                ),
                (
                    "concession-complex",
                    "Complex sentences with concession ('although', 'despite', 'whereas')",
                    "Complex sentences",
                    "'Although / even though / whereas' introduce a full clause (subject + verb). 'Despite / in spite of' introduce a noun phrase or -ing form (never a bare clause).",
                    "Although costs rose, demand held steady. Despite rising costs, demand held steady.",
                    "Check whether what follows the linker is a noun phrase or a subject + verb clause.",
                    "Complete the sentence: ___ the sharp rise in tuition fees, international applications continued to grow.",
                    ["Although", "Despite", "Whereas"],
                    ["Despite"],
                    "'The sharp rise in tuition fees' is a noun phrase, so it requires the preposition 'Despite'.",
                    "Rewrite the sentence above using 'Although' followed by a full clause.",
                ),
                (
                    "subordination-participles",
                    "Participle clauses for concise Academic synthesis",
                    "Complex sentences",
                    "Present and past participle clauses compress two related ideas smoothly when both clauses share the same subject ('Faced with rising rents, young graduates moved to suburban towns').",
                    "Designed to reduce peak traffic, the ring road cut commute times by 22%.",
                    "Make sure the subject right after the comma is the person or thing doing/receiving the participle.",
                    "Choose the sentence without a dangling participle.",
                    [
                        "Walking into the laboratory, the microscope was already switched on.",
                        "Funded by municipal bonds, the tram extension opened ahead of schedule.",
                        "Having analysed the survey, the results appeared inconclusive.",
                    ],
                    ["Funded by municipal bonds, the tram extension opened ahead of schedule."],
                    "'The tram extension' is the logical subject of 'Funded by municipal bonds'.",
                    "Combine these two sentences with a participle clause: 'The policy was introduced in 2018. It halved plastic bag use.'",
                ),
                (
                    "connectors-discourse",
                    "Connectors & punctuation ('however', 'therefore', 'moreover')",
                    "Connectors",
                    "Conjunctive adverbs ('however', 'therefore', 'furthermore') link two independent sentences with a period or semicolon — never a bare comma splice.",
                    "Correct: Funding declined; however, output rose. (Avoid: Funding declined, however output rose.)",
                    "Look for a period or semicolon before 'however' when joining two complete clauses.",
                    "Choose the correctly punctuated Academic sentence.",
                    [
                        "Enrolment grew rapidly, however, classroom space stayed unchanged.",
                        "Enrolment grew rapidly; however, classroom space stayed unchanged.",
                        "Enrolment grew rapidly; however classroom space stayed unchanged.",
                    ],
                    ["Enrolment grew rapidly; however, classroom space stayed unchanged."],
                    "A semicolon before 'however' and a comma after it prevents a comma splice.",
                    "Join two contrasting claims about online courses using '; however,' accurately.",
                ),
            ],
        ),
        (
            "g-cohesion-academic",
            "Cohesion, Hedging & Academic Register",
            [
                (
                    "reference-substitution",
                    "Cohesion through reference ('this trend', 'the former', 'those')",
                    "Cohesion",
                    "Avoid repeating full nouns by using 'this + summary noun' ('this shift', 'this disparity') and 'that/those of' in comparisons.",
                    "Urban literacy rates exceeded those of rural districts by 14 percentage points.",
                    "Use 'those of' to stand in for a plural noun ('rates') and 'that of' for a singular noun ('rate').",
                    "Complete the comparison: The carbon footprint of air freight is far higher than ___ sea transport.",
                    ["those of", "that of", "it of"],
                    ["that of"],
                    "'The carbon footprint' is singular, so 'that of' replaces it cleanly.",
                    "Rewrite to avoid repetition using 'this trend' or 'that of': 'The cost of housing in Tokyo is higher than the cost of housing in Osaka.'",
                ),
                (
                    "nominalisation",
                    "Nominalisation for formal Academic Cohesion",
                    "Cohesion",
                    "Turning a verb or adjective into a noun phrase ('rapidly expanded' → 'this rapid expansion') links sentences smoothly and raises lexical precision in Task 1 & 2.",
                    "The city expanded its metro network. This expansion lowered rush-hour delays.",
                    "Select the noun form that cleanly summarizes the previous verb action.",
                    "Choose the most cohesive follow-up sentence to: 'Manufacturers reduced packaging weight by 30%.'",
                    [
                        "This reduction lowered transport emissions across the supply chain.",
                        "Because they reduced it, so transport emissions went down.",
                        "Reducing was good for transport emissions.",
                    ],
                    ["This reduction lowered transport emissions across the supply chain."],
                    "'This reduction' nominalises 'reduced' and forms an immediate cohesive bridge.",
                    "Nominalise the verb in sentence 1 to start sentence 2: 'Universities increased scholarship funding. This ___...'",
                ),
                (
                    "academic-hedging",
                    "Academic hedging: adverbs, verbs & quantifiers",
                    "Academic hedging",
                    "Strong Band 7+ essays qualify generalisations using hedging verbs ('tend to', 'appear to'), adverbs ('largely', 'primarily'), and quantifiers ('a significant proportion of').",
                    "Unhedged: Commuters hate buses. Hedged: Many commuters appear reluctant to switch to buses when routes are infrequent.",
                    "Pick the option that avoids sweeping words like 'always', 'every', or 'proves beyond doubt'.",
                    "Choose the accurately hedged Academic sentence.",
                    [
                        "Every remote worker always loses motivation without office supervision.",
                        "Remote workers may experience reduced team cohesion unless regular check-ins are maintained.",
                        "Remote work completely destroys productivity everywhere.",
                    ],
                    ["Remote workers may experience reduced team cohesion unless regular check-ins are maintained."],
                    "'May experience ... unless' presents a nuanced, defensible Academic claim.",
                    "Rewrite with two hedging devices: 'Watching short videos ruins young people's attention spans.'",
                ),
                (
                    "trend-language-syntax",
                    "Accurate trend syntax: verb+adverb vs adjective+noun",
                    "Accurate descriptions of trends",
                    "Master both Task 1 trend patterns: [Subject + trend verb + adverb] ('Sales rose sharply') and [There was a + adjective + trend noun + in ...] ('There was a sharp rise in sales').",
                    "Verb pattern: Exports fell slightly. Noun pattern: There was a slight fall in exports.",
                    "Use an adjective before a noun ('a steady increase') and an adverb after a verb ('increased steadily').",
                    "Complete the noun-phrase trend structure: Between 2016 and 2019, there was a ___ decline in coal consumption.",
                    ["steadily", "steady", "steadiness"],
                    ["steady"],
                    "The slot modifies the noun 'decline', so it requires the adjective 'steady'.",
                    "Convert this verb+adverb sentence into a 'There was a...' noun-phrase sentence: 'Solar output grew dramatically in 2022.'",
                ),
                (
                    "cause-and-effect",
                    "Expressing cause and effect accurately",
                    "Expressing cause and effect",
                    "Distinguish cause-first ('lead to', 'result in', 'give rise to') from effect-first ('result from', 'stem from', 'be attributed to').",
                    "Cause → Effect: Deforestation leads to soil erosion. Effect → Cause: Soil erosion stems from deforestation.",
                    "Check whether the subject is the CAUSE or the RESULT.",
                    "Complete the sentence: Persistent groundwater depletion often ___ prolonged over-extraction for irrigation.",
                    ["results in", "results from", "leads to"],
                    ["results from"],
                    "Groundwater depletion is the EFFECT, and over-extraction is the CAUSE → 'results from'.",
                    "Write one cause-first sentence with 'lead to' and one effect-first sentence with 'stem from'.",
                ),
            ],
        ),
        (
            "g-argument-errors",
            "Argument Development & Eliminating Common IELTS Errors",
            [
                (
                    "concession-refutation",
                    "Argument development: balancing concession and refutation",
                    "Argument development",
                    "High-scoring Task 2 paragraphs acknowledge a counter-argument ('While critics argue that...') before advancing a stronger reasoned rebuttal ('nevertheless, long-term evidence indicates...').",
                    "While congestion charges place an upfront cost on drivers, the revenue can fund faster public transit for the wider population.",
                    "Use 'While' or 'Admittedly' to introduce the opposing view cleanly before your own position.",
                    "Choose the best concession-and-rebuttal sentence for a Task 2 essay.",
                    [
                        "Although bike lanes cost money, but they are good.",
                        "While dedicated bike lanes require initial municipal funding, they substantially reduce commuter injuries and air pollution.",
                        "Bike lanes cost money. Also they are good.",
                    ],
                    ["While dedicated bike lanes require initial municipal funding, they substantially reduce commuter injuries and air pollution."],
                    "Avoid pairing 'although' with 'but' in the same sentence. 'While X, Y' delivers clean, formal balance.",
                    "Write a 'While ..., ...' concession-and-rebuttal sentence on whether university should be free.",
                ),
                (
                    "exemplification-precision",
                    "Introducing evidence & examples cleanly",
                    "Argument development",
                    "Integrate examples smoothly using 'For instance, [clause]' or 'such as [noun phrase]' — never follow 'such as' with a full clause or write 'For example' as a fragment.",
                    "Correct: Renewable sources, such as geothermal and tidal power, offer steady output.",
                    "'Such as' takes noun phrases; 'For instance' takes a full sentence.",
                    "Choose the grammatically accurate example sentence.",
                    [
                        "Cities can encourage walking. For example, wide shaded pavements and safe crossings.",
                        "Cities can encourage walking through measures such as wide shaded pavements and safe crossings.",
                        "Cities can encourage walking such as they build wide shaded pavements.",
                    ],
                    ["Cities can encourage walking through measures such as wide shaded pavements and safe crossings."],
                    "'Measures such as + noun phrases' avoids both fragments and clause-after-'such as' errors.",
                    "Add a specific example using 'For instance,' followed by a full subject + verb clause.",
                ),
                (
                    "countable-uncountable-errors",
                    "Fixing common countable/uncountable noun errors",
                    "Common Writing and Speaking errors",
                    "Key IELTS uncountable nouns NEVER take 'a/an' or plural '-s': 'information', 'research', 'equipment', 'evidence', 'advice', 'transport', 'accommodation'.",
                    "Correct: Valuable research suggests... / Several pieces of equipment... (Not: many researches / an advice.)",
                    "Check whether the noun is uncountable in Academic English.",
                    "Choose the error-free Academic sentence.",
                    [
                        "Recent researches provide many useful informations about sleep.",
                        "Recent research provides useful evidence on adolescent sleep patterns.",
                        "Universities need a new laboratory equipments.",
                    ],
                    ["Recent research provides useful evidence on adolescent sleep patterns."],
                    "Both 'research' and 'evidence' are uncountable and take singular verbs without plural '-s'.",
                    "Correct this sentence: 'The university offered helpful advices and modern accommodations to new students.'",
                ),
                (
                    "verb-pattern-errors",
                    "Fixing common verb patterns: infinitive vs -ing & 'enable/allow'",
                    "Common Writing and Speaking errors",
                    "Master high-frequency IELTS verb patterns: 'enable/allow + object + to-infinitive', 'suggest + -ing / that-clause' (never 'suggest someone to'), and 'avoid + -ing'.",
                    "Correct: Digital archives enable researchers to compare manuscripts quickly.",
                    "Check whether the verb requires 'object + to-infinitive' or '-ing'.",
                    "Choose the accurate verb pattern.",
                    [
                        "Flexible hours allow parents balancing childcare and career goals.",
                        "Flexible hours allow parents to balance childcare and career goals.",
                        "Experts suggest governments to subsidise insulation.",
                    ],
                    ["Flexible hours allow parents to balance childcare and career goals."],
                    "'Allow + object + to-infinitive' is required; 'suggest' takes '-ing' or 'that + clause', never 'object + to'.",
                    "Write one sentence with 'enable ... to ...' and one with 'suggest that ...'.",
                ),
                (
                    "percent-number-errors",
                    "Fixing common Task 1 figure, percent & modifier errors",
                    "Common Writing and Speaking errors",
                    "Use 'percent' (never plural 'percents') directly after a number ('42 percent'); use 'the percentage of' without a specific number before it ('the percentage of graduates').",
                    "Correct: Roughly 42 percent of respondents agreed; the percentage of undecided voters fell.",
                    "Check whether an exact number sits directly in front of the word.",
                    "Choose the accurate Task 1 data sentence.",
                    [
                        "By 2015, the percent of solar electricity rose to a 18 percents.",
                        "By 2015, the percentage of solar electricity had risen to 18 percent.",
                        "By 2015, percentage of solar electricity rose to 18 percentage.",
                    ],
                    ["By 2015, the percentage of solar electricity had risen to 18 percent."],
                    "'The percentage of' + noun phrase, and '18 percent' (singular, no article 'a').",
                    "Write a Task 1 sentence that accurately uses BOTH 'the percentage of' and an exact '... percent' figure.",
                ),
            ],
        ),
    ]

    units: list[dict[str, Any]] = []
    for uid, utitle, lspecs in lessons_by_unit:
        lessons = []
        for slug, ltitle, focus, learn, example, hint, prompt, opts, ans, expl, apply_p in lspecs:
            lessons.append(
                {
                    "id": f"gram-{slug}",
                    "title": f"{ltitle}",
                    "activities": [
                        _act(
                            f"gram-{slug}-check",
                            f"{focus} · Guided Practice",
                            "grammar",
                            "grammar",
                            prompt,
                            learn,
                            example,
                            hint,
                            expl,
                            options=opts,
                            answers=ans,
                        ),
                        _act(
                            f"gram-{slug}-apply",
                            f"{focus} · Production & Review",
                            "grammar",
                            "reflection",
                            apply_p,
                            f"Apply {ltitle.lower()} in your own Academic IELTS sentence, then check against the rule.",
                            example,
                            hint,
                            f"Review your sentence carefully: {expl}",
                        ),
                    ],
                }
            )
        units.append({"id": uid, "title": utitle, "lessons": lessons})

    return {
        "id": "academic-grammar",
        "title": "Academic IELTS Grammar Foundations (30 Lessons)",
        "series": "IELTS Atlas Academic",
        "description": "Thirty structured grammar lessons covering sentence structure, tenses, passive processes, complex clauses, hedging, trend syntax, cause-and-effect, and high-frequency Writing and Speaking error correction.",
        "version": 1,
        "level": "Foundation to Advanced",
        "band": "4.5–8.0",
        "skills": ["grammar", "writing", "speaking"],
        "objectives": [
            "Master clause structure, agreement, articles, tenses, modals and passive constructions for Academic IELTS",
            "Build cohesive complex sentences with relative clauses, conditionals, connectors and hedging",
            "Eliminate high-frequency Writing Task 1, Writing Task 2 and Speaking grammar errors",
        ],
        "minutes": 300,
        "prerequisites": [],
        "source": "Atlas original",
        "units": units,
    }


def build_academic_vocabulary() -> dict[str, Any]:
    """12 structured Academic Vocabulary lessons (24 activities) grounded in verified exact-match BlackTim words."""
    # Every `word` below was queried directly from PostgreSQL `vocabulary` with status='exact_match' & sense_id IS NOT NULL!
    vocab_units = [
        (
            "v-academic-core",
            "Academic Lexis, Collocations & Word Families",
            [
                (
                    "core-academic",
                    "Core Academic Verbs & Nouns (CEFR B1–B2)",
                    "concept",
                    "Academic writing replaces vague everyday words ('thing', 'get') with precise nominal and verbal lexis such as 'concept', 'achieve', and 'enable' (verified exact-match entries in your Atlas lexicon).",
                    "Vague: The tool helps people do things faster. Academic: The platform enables learners to achieve measurable progress.",
                    "Look for the formal verb that collocates with 'researchers to compare'.",
                    "Choose the precise Academic verb: Open-access repositories ___ researchers to verify earlier findings independently.",
                    ["enable", "make", "let"],
                    ["enable"],
                    "'Enable + object + to-infinitive' is a core B2 Academic verb structure (verified BlackTim exact match).",
                    "Write two Academic sentences using 'concept' (B2) and 'achieve' (B1), then open either word in Vocabulary to decide whether to add it to your FSRS deck.",
                ),
                (
                    "topic-terminology",
                    "Topic-Specific Terminology: Environment & Economics (CEFR B2–C1)",
                    "ecologically",
                    "High lexical resource scores rely on accurate topic-specific terms ('endangered', 'ecologically', 'economist', 'commodity') used in natural collocations rather than memorised clichés.",
                    "An economist warned that ecologically fragile wetlands face irreversible commercial pressure.",
                    "Match the adverb modifying the adjective 'sustainable'.",
                    "Choose the accurate Academic collocation: Urban planners aim to design ___ sustainable transit corridors.",
                    ["ecologically", "economist", "endangered"],
                    ["ecologically"],
                    "'Ecologically sustainable' is a standard B2 Academic adverb + adjective collocation.",
                    "Write a short 2-sentence paragraph about environmental policy using 'endangered' and 'ecologically'.",
                ),
                (
                    "word-families",
                    "Academic Word Families & Morphological Accuracy",
                    "considerably",
                    "Controlling word families (considerable [adj] / considerably [adv]; achieve [v] / achievement [n]; creative [adj] / creativity [n]) prevents part-of-speech errors in essays.",
                    "Adjective: a considerable rise. Adverb: rose considerably.",
                    "Identify whether the gap modifies a verb (adverb) or a noun (adjective).",
                    "Complete the sentence with the correct word-family form: Household solar adoption grew ___ after subsidies took effect.",
                    ["considerable", "considerably", "considerate"],
                    ["considerably"],
                    "'Grew' is a verb, requiring the adverb 'considerably' (B2 exact match). Note 'considerate' means thoughtful of others — a different meaning.",
                    "Use both 'considerable' (adjective) and 'considerably' (adverb) accurately in two sentences describing a chart.",
                ),
            ],
        ),
        (
            "v-register-data",
            "Formal Register, Trends & Comparisons",
            [
                (
                    "formal-register",
                    "Formal Academic Register & Avoiding Colloquialisms",
                    "beneficial",
                    "Replace conversational phrases ('really good', 'a lot of', 'get rid of') with formal Academic equivalents ('beneficial', 'substantial', 'abolish').",
                    "Informal: Getting rid of lead paint was really good for kids. Formal: Abolishing lead paint proved highly beneficial for child health.",
                    "Pick the formal Academic adjective pairing with 'for public health'.",
                    "Replace the informal phrase 'really good' in: Regular urban green space is [really good] for mental wellbeing.",
                    ["beneficial", "cheerfully", "cheeky"],
                    ["beneficial"],
                    "'Beneficial' (B2 exact match) is the formal Academic equivalent of 'really good / helpful'.",
                    "Rewrite this informal sentence in formal Academic register using 'abolish' or 'compulsory': 'Schools shouldn't get rid of music lessons because they're super good.'",
                ),
                (
                    "trend-vocabulary",
                    "Trend Descriptions & Precision Adverbs (Task 1)",
                    "drastically",
                    "Distinguish magnitude ('drastically', 'considerably', 'marginally') and direction ('downwards', 'decline', 'peak') when summarising numerical data.",
                    "Coal exports fell drastically between 2015 and 2022 before stabilising.",
                    "Choose the C1 adverb describing a very steep drop.",
                    "Complete the Task 1 sentence: Following the 2019 tariff reform, imported diesel volumes dropped ___.",
                    ["drastically", "eagerly", "curiously"],
                    ["drastically"],
                    "'Dropped drastically' (C1 exact match) conveys a steep, sharp fall objectively.",
                    "Write two Task 1 trend sentences using 'drastically' and 'approximately' (B1 exact match).",
                ),
                (
                    "comparison-language",
                    "Comparison & Contrast Language",
                    "equivalent",
                    "Go beyond 'bigger/smaller' by using precise equivalence and contrast vocabulary: 'equivalent to', 'alternative', 'proportion', 'drawback'.",
                    "The annual output of the new wind farm is roughly equivalent to the electricity demand of 40,000 homes.",
                    "Choose the C1 adjective meaning equal in value or amount.",
                    "Complete the comparison: One hour of high-speed rail travel produces emissions roughly ___ to a short local bus trip.",
                    ["equivalent", "alike", "affluent"],
                    ["equivalent"],
                    "'Equivalent to' (C1 exact match) expresses quantitative parity accurately in Academic Writing.",
                    "Compare two transport or study options using 'equivalent' and 'alternative'.",
                ),
            ],
        ),
        (
            "v-process-cause",
            "Process Descriptions, Cause & Effect, Argumentation",
            [
                (
                    "process-language",
                    "Process & Sequencing Vocabulary (Task 1 Diagrams)",
                    "efficiently",
                    "Describe man-made and natural processes clearly using stage verbs ('allocate', 'detect', 'extract') and manner adverbs ('efficiently', 'artificially').",
                    "Sensors detect moisture levels so irrigation pumps distribute water efficiently.",
                    "Pick the B2 adverb meaning 'without wasting energy or resources'.",
                    "Complete the process description: Automated sorting optical scanners separate plastics far more ___ than manual labour.",
                    ["efficiently", "anxiously", "boldly"],
                    ["efficiently"],
                    "'Efficiently' (B2 exact match) describes high-output, low-waste performance in technical processes.",
                    "Describe a 3-step recycling or water-filtration process using 'detect' and 'efficiently'.",
                ),
                (
                    "cause-effect-lexis",
                    "Cause, Consequence & Policy Impact Vocabulary",
                    "disastrous",
                    "Articulate policy consequences accurately using evaluative Academic lexis: 'disastrous', 'alarming', 'downside', 'drawback', 'dissatisfaction'.",
                    "An alarming decline in pollinator numbers could have disastrous consequences for regional harvests.",
                    "Choose the C1 adjective describing severe negative consequences.",
                    "Complete the Task 2 claim: Neglecting flood-defence maintenance can have ___ consequences for coastal communities.",
                    ["disastrous", "delightful", "decorative"],
                    ["disastrous"],
                    "'Disastrous consequences' (C1 exact match) is a high-precision Academic collocation.",
                    "Write a cause-and-effect paragraph sentence using 'drawback' (C1) or 'alarming' (C1).",
                ),
                (
                    "argumentation-lexis",
                    "Argumentation, Debate & Evaluative Stance",
                    "controversial",
                    "Frame Task 2 debates accurately without emotional exaggeration using 'controversial', 'convincing', 'admittedly', 'biased', and 'compulsory'.",
                    "Admittedly, congestion pricing remains controversial, yet the traffic reductions are convincing.",
                    "Choose the B2 adjective describing a policy that generates strong public disagreement.",
                    "Complete the Task 2 opening: Whether national service should be ___ remains a highly ___ issue.",
                    ["compulsory / controversial", "affluent / affordable", "edible / eligible"],
                    ["compulsory / controversial"],
                    "'Compulsory' and 'controversial' (both verified B2 exact matches) accurately frame policy debates.",
                    "Write a Task 2 thesis statement using 'controversial' and 'convincing' (C1).",
                ),
            ],
        ),
        (
            "v-paraphrase-speaking",
            "Paraphrasing & Speaking Lexical Flexibility",
            [
                (
                    "paraphrasing-verbs",
                    "Paraphrasing Prompts Without Distorting Meaning",
                    "allocate",
                    "Effective paraphrasing preserves exact scope while replacing wording ('give money to' → 'allocate funding to'; 'problems' → 'drawbacks / dilemmas'). Never swap in an inaccurate synonym.",
                    "Prompt: Governments should spend more money on healthcare. Paraphrase: Public authorities ought to allocate greater funding to healthcare.",
                    "Choose the C1 verb meaning 'distribute resources for a specific purpose'.",
                    "Choose the closest accurate Academic paraphrase of 'give more public money to rural clinics'.",
                    [
                        "allocate greater public funding to rural clinics",
                        "abolish public funding for rural clinics",
                        "bribe rural clinics with public funding",
                    ],
                    ["allocate greater public funding to rural clinics"],
                    "'Allocate' (C1 exact match) accurately paraphrases distributing public funds without changing meaning.",
                    "Paraphrase this prompt using 'allocate' or 'dilemma': 'Cities face a hard choice about where to spend transport money.'",
                ),
                (
                    "speaking-nuance",
                    "Speaking Part 2–3 Precision & Natural Collocation",
                    "affordable",
                    "In Speaking Parts 2 and 3, natural precision ('affordable housing', 'deprived neighbourhood', 'bilingual education', 'commonly') beats stiff memorised templates.",
                    "Speaking Part 3: Finding affordable housing close to university campuses is commonly cited as students' main concern.",
                    "Select the C1 adjective meaning 'reasonably priced for ordinary people'.",
                    "Complete the Speaking Part 3 response: Many young graduates struggle to find ___ accommodation near city-centre workplaces.",
                    ["affordable", "addictive", "arrogant"],
                    ["affordable"],
                    "'Affordable accommodation' (C1 exact match) is natural, precise, and idiomatic in IELTS Speaking.",
                    "Record or draft a 30-second Speaking Part 3 answer about housing or transport using 'affordable' and 'commonly'.",
                ),
                (
                    "lexical-review-fsrs",
                    "Personalised Lexical Selection & FSRS Review Strategy",
                    "essentially",
                    "Do not memorise random word lists. Select high-utility Academic words you actually misread or want to use in Writing/Speaking, inspect verified senses, and add ONLY your chosen words to your FSRS deck.",
                    "High-utility discourse markers like 'essentially', 'evidently', and 'alternatively' transfer across every IELTS topic.",
                    "Choose the B2 adverb used to summarise the core point of an argument.",
                    "Complete the Speaking Part 3 summary: ___, both public transit and remote work reduce peak-hour congestion, though in different ways.",
                    ["Essentially", "Angrily", "Anxiously"],
                    ["Essentially"],
                    "'Essentially' (B2 exact match) smoothly signals a concise conceptual summary.",
                    "Name 3 Academic words from this course you want to look up in the Vocabulary explorer and add to your personal FSRS review deck.",
                ),
            ],
        ),
    ]

    units = []
    for uid, utitle, lspecs in vocab_units:
        lessons = []
        for slug, ltitle, word, learn, ex, hint, prompt, opts, ans, expl, apply_p in lspecs:
            lessons.append(
                {
                    "id": f"voc-{slug}",
                    "title": ltitle,
                    "activities": [
                        _act(
                            f"voc-{slug}-check",
                            f"{ltitle} · Contextual Practice",
                            "vocabulary",
                            "vocabulary",
                            prompt,
                            learn,
                            ex,
                            hint,
                            expl,
                            options=opts,
                            answers=ans,
                            word=word,
                        ),
                        _act(
                            f"voc-{slug}-apply",
                            f"{ltitle} · Active Usage & FSRS Selection",
                            "vocabulary",
                            "reflection",
                            apply_p,
                            "Use the target vocabulary in your own context, then open the linked Vocabulary entry to review its verified sense and optionally add it to your FSRS cards.",
                            ex,
                            hint,
                            f"Self-check: {expl} Verified exact-match provenance is shown inside the Vocabulary explorer.",
                            word=word,
                        ),
                    ],
                }
            )
        units.append({"id": uid, "title": utitle, "lessons": lessons})

    return {
        "id": "academic-vocabulary",
        "title": "Academic IELTS Vocabulary & Collocations",
        "series": "IELTS Atlas Academic",
        "description": "Contextual Academic vocabulary development across 12 domains: academic lexis, topic terminology, collocations, word families, formal register, trends, comparisons, processes, cause and effect, argumentation, paraphrasing and Speaking flexibility.",
        "version": 1,
        "level": "Developing to Advanced",
        "band": "5.0–8.0",
        "skills": ["vocabulary", "reading", "writing", "speaking"],
        "objectives": [
            "Apply verified exact-match B1–C1 Academic collocations and word families accurately",
            "Maintain formal register across Task 1 data/process descriptions and Task 2 arguments",
            "Select high-utility words for personal FSRS spaced-repetition review",
        ],
        "minutes": 180,
        "prerequisites": [],
        "source": "Atlas original",
        "units": units,
    }


def build_pronunciation_20() -> dict[str, Any]:
    """20 structured Pronunciation & Fluency activities across 4 units (covering all 10 required areas).

    Mixes objective discrimination/awareness checks with guided listen-and-repeat recording & self-review.
    Never claims speech-to-text accuracy as an authoritative pronunciation score.
    """
    # Use verified existing Atlas original audio tracks + verified textbook pronunciation tracks where present
    p_units: list[tuple[str, str, list[dict[str, Any]]]] = [
        (
            "p-stress",
            "Word Stress & Syllable Rhythm",
            [
                {
                    "id": "pron-word-stress-nouns",
                    "title": "Word Stress · Two-Syllable Noun vs Verb Pairs",
                    "activities": [
                        _act(
                            "pron-a01-noun-verb-stress",
                            "Identify Primary Stress in Noun vs Verb Pairs",
                            "pronunciation",
                            "single",
                            "In Academic English, many two-syllable words shift stress between noun and verb (e.g. 'a RE-cord' vs 'to re-CORD'). Which option correctly marks stress for the NOUN in: 'The graph shows a sharp ___ in exports.'?",
                            "Two-syllable noun/verb homographs typically stress the FIRST syllable as a noun (IN-crease, DE-crease, EX-port) and the SECOND syllable as a verb (in-CREASE, de-CREASE, ex-PORT).",
                            "Noun: There was an IN-crease. Verb: Prices in-CREASE.",
                            "Notice the article 'a sharp ___' calls for a noun.",
                            "As a noun, 'IN-crease' stresses the first syllable (/ˈɪn.kriːs/). Say both forms aloud and notice the pitch rise on the stressed syllable.",
                            options=["IN-crease", "in-CREASE"],
                            answers=["IN-crease"],
                        )
                    ],
                },
                {
                    "id": "pron-word-stress-suffixes",
                    "title": "Word Stress · Academic Suffixes (-tion, -ity, -ic)",
                    "activities": [
                        _act(
                            "pron-a02-suffix-stress",
                            "Predict Primary Stress Before -tion & -ity",
                            "pronunciation",
                            "single",
                            "Where does primary word stress fall in 'ac-com-mo-da-tion' and 'u-ni-ver-si-ty'?",
                            "Words ending in -tion/-sion stress the syllable immediately BEFORE the suffix (ac-com-mo-DA-tion, pol-LU-tion). Words ending in -ity stress the syllable BEFORE -ity (u-ni-VER-si-ty, re-spon-si-BIL-i-ty).",
                            "ed-u-CA-tion · pro-DUC-tion · e-lec-TRI-ci-ty",
                            "Count back one syllable from '-tion' and '-ity'.",
                            "Primary stress falls on DA in ac-com-mo-DA-tion and VER in u-ni-VER-si-ty. Unstressed vowels reduce toward schwa (/ə/).",
                            options=[
                                "ac-com-mo-DA-tion / u-ni-VER-si-ty",
                                "AC-com-mo-da-tion / U-ni-ver-si-ty",
                                "ac-COM-mo-da-tion / u-ni-ver-si-TY",
                            ],
                            answers=["ac-com-mo-DA-tion / u-ni-VER-si-ty"],
                        )
                    ],
                },
                {
                    "id": "pron-word-stress-repeat",
                    "title": "Listen-and-Repeat · Multisyllabic Academic Stress",
                    "activities": [
                        _act(
                            "pron-a03-stress-repeat",
                            "Record & Self-Review: Multisyllabic Topic Vocabulary",
                            "pronunciation",
                            "speaking",
                            "Read aloud and record these six Academic IELTS words inside full sentences: (1) en-VI-ron-ment, (2) ge-OG-ra-phy, (3) AR-chi-tec-ture, (4) e-CON-o-my, (5) e-co-NOM-ic, (6) re-spon-si-BIL-i-ty. Play back your recording and note which words shifted stress clearly.",
                            "Notice stress shifts inside word families: e-CON-o-my → e-co-NOM-ic. Make the stressed syllable slightly louder, longer, and clearer in pitch.",
                            "The e-CON-o-my grew after e-co-NOM-ic reforms.",
                            "Tap once on the desk on each capitalised syllable as you speak.",
                            "Guided self-review: check whether you shifted stress from CON (economy) to NOM (economic) and reduced unstressed vowels. No automatic pronunciation score is applied.",
                            practice="speaking",
                        )
                    ],
                },
                {
                    "id": "pron-sentence-stress-content",
                    "title": "Sentence Stress · Content Words vs Function Words",
                    "activities": [
                        _act(
                            "pron-a04-sentence-stress",
                            "Choose the Meaning-Bearing Stressed Words",
                            "pronunciation",
                            "single",
                            "In natural English rhythm, speakers stress content words (nouns, main verbs, adjectives, negatives) and weaken function words (to, the, of, in, are). Which version highlights the natural sentence stress in: 'I prefer studying in the library because it is quiet.'?",
                            "Stressing every word equally sounds robotic and lowers IELTS Pronunciation band scores. Highlighting key content words makes your answer effortless to follow.",
                            "I've been HERE since I came to uni-VER-sity.",
                            "Keep pronouns, prepositions and articles light and fast.",
                            "PREFER, STUDYING, LIBRARY, and QUIET carry the speaker's core meaning and take the rhythmic beats.",
                            options=[
                                "I pre-FER STUD-ying in the LI-brary because it is QUI-et.",
                                "I prefer studying IN THE library BECAUSE IT IS quiet.",
                                "I pre-FER studying in THE library be-CAUSE it is quiet.",
                            ],
                            answers=["I pre-FER STUD-ying in the LI-brary because it is QUI-et."],
                        )
                    ],
                },
                {
                    "id": "pron-contrastive-stress",
                    "title": "Contrastive Stress · Clarifying Opinions in Speaking Part 3",
                    "activities": [
                        _act(
                            "pron-a05-contrastive-stress",
                            "Record & Self-Review: Contrastive Stress for Comparison",
                            "pronunciation",
                            "speaking",
                            "Record yourself speaking these two contrast sentences aloud, placing clear extra stress on the contrasting words in capitals:\n1. 'Online courses save COMMUTING time, whereas classroom seminars build DEEPER discussion.'\n2. 'I didn't say public transit was EXPENSIVE — I said it was INFREQUENT.'\nListen back and note whether the contrast was unmistakably clear.",
                            "Contrastive stress lets an examiner hear your argument structure immediately in Speaking Part 3 comparisons.",
                            "Not ONLY faster, but MORE reliable.",
                            "Pause briefly (0.3s) before 'whereas' and rise slightly on the first contrasted idea.",
                            "Guided self-review: check whether both contrasted pairs stood out clearly above surrounding words on playback.",
                            practice="speaking",
                        )
                    ],
                },
            ],
        ),
        (
            "p-intonation",
            "Intonation & Expressive Phrasing",
            [
                {
                    "id": "pron-intonation-lists",
                    "title": "Intonation · Rising on Lists, Falling on Final Items",
                    "activities": [
                        _act(
                            "pron-a06-list-intonation",
                            "Recognise Open-List Rise and Final-Item Fall",
                            "pronunciation",
                            "single",
                            "When giving a three-part list in Speaking Part 1 ('I enjoy reading, cycling, and cooking'), what intonation pattern signals that your list is complete?",
                            "A slight rise (↗) on non-final items tells the listener 'more is coming'; a clear fall (↘) on the final item signals completion.",
                            "We studied history (↗), geography (↗), and economics (↘).",
                            "Think about which direction signals 'still continuing' vs 'finished'.",
                            "Rising on the first two items and falling on the final item ('reading ↗, cycling ↗, and cooking ↘') sounds natural and complete.",
                            options=[
                                "Rise on 'reading' and 'cycling', fall on 'cooking'",
                                "Fall sharply on all three items",
                                "Rise on all three items including 'cooking'",
                            ],
                            answers=["Rise on 'reading' and 'cycling', fall on 'cooking'"],
                        )
                    ],
                },
                {
                    "id": "pron-intonation-questions",
                    "title": "Intonation · Wh- Questions vs Yes/No Questions",
                    "activities": [
                        _act(
                            "pron-a07-question-intonation",
                            "Match Intonation to Question Type",
                            "pronunciation",
                            "single",
                            "In standard English, which question typically ends with a FALLING tone (↘) rather than a rising tone?",
                            "Information (Wh-) questions ('Where do you study? ↘') usually end with falling intonation, whereas Yes/No questions ('Do you enjoy living there? ↗') typically rise.",
                            "Yes/No: Are you ready? ↗  |  Wh-: Why did you choose biology? ↘",
                            "Look for the open information question starting with a Wh- word.",
                            "'What changes have taken place in your hometown?' is a Wh- question and naturally uses falling intonation at the end.",
                            options=[
                                "What changes have taken place in your hometown?",
                                "Do you often use public transport?",
                                "Have you ever visited another country?",
                            ],
                            answers=["What changes have taken place in your hometown?"],
                        )
                    ],
                },
                {
                    "id": "pron-intonation-attitude",
                    "title": "Intonation · Conveying Certainty vs Hesitation",
                    "activities": [
                        _act(
                            "pron-a08-attitude-repeat",
                            "Record & Self-Review: Fall-Rise for Nuanced Concession",
                            "pronunciation",
                            "speaking",
                            "Record yourself delivering this Speaking Part 3 response using a gentle fall-rise on 'expensive' (signalling 'but...') and a firm fall on 'worthwhile':\n'It's true that high-speed rail is expensive (↘↗), yet in the long run it's genuinely worthwhile (↘).'\nPlay back your clip and self-review your pitch movement.",
                            "A fall-rise tone on a conceded point naturally prepares the listener for your counter-point without flat monotone delivery.",
                            "It's convenient (↘↗), although it can get crowded (↘).",
                            "Avoid dropping completely flat at the comma before 'yet'.",
                            "Guided self-review: listen for pitch variation across the two halves of the sentence rather than a flat monotone.",
                            practice="speaking",
                        )
                    ],
                },
                {
                    "id": "pron-chunking-pausing",
                    "title": "Thought Groups & Natural Pausing",
                    "activities": [
                        _act(
                            "pron-a09-chunking",
                            "Insert Natural Thought-Group Pauses",
                            "pronunciation",
                            "single",
                            "Where should a speaker place brief natural pauses (/) to keep this Speaking Part 2 sentence clear and fluent?",
                            "Fluent speakers pause at clause and phrase boundaries (thought groups), not randomly inside a noun phrase or between an article and its noun.",
                            "Last summer / I visited a small coastal museum / that displays traditional wooden boats.",
                            "Check that no pause splits an adjective from its noun or 'to' from its verb.",
                            "Pausing at grammatical phrase boundaries ('Two years ago / I attended an architecture exhibition / in the old railway station.') supports both fluency and listener comprehension.",
                            options=[
                                "Two years ago / I attended an architecture exhibition / in the old railway station.",
                                "Two years / ago I attended an / architecture exhibition in the / old railway station.",
                                "Two / years ago I / attended an architecture / exhibition in the old railway station.",
                            ],
                            answers=["Two years ago / I attended an architecture exhibition / in the old railway station."],
                        )
                    ],
                },
                {
                    "id": "pron-chunking-practice",
                    "title": "Guided Speaking · Smooth Chunking in Part 2 Cue Cards",
                    "activities": [
                        _act(
                            "pron-a10-chunking-speak",
                            "Record & Self-Review: 45-Second Thought-Group Delivery",
                            "pronunciation",
                            "speaking",
                            "Speak for 45 seconds describing a useful building or public space in your city. Aim to pause ONLY at clause boundaries (no mid-phrase hesitation) and record yourself for playback self-review.",
                            "Fluent pacing is about smooth thought groups, not speaking as fast as possible.",
                            "What I appreciate most / is the quiet reading room upstairs / where students can focus without distraction.",
                            "Take one calm breath at each clause boundary instead of filling silence with repeated 'um'.",
                            "Guided self-review: listen back and count whether your pauses fell at clause boundaries rather than mid-phrase.",
                            practice="speaking",
                        )
                    ],
                },
            ],
        ),
        (
            "p-connected-contrasts",
            "Connected Speech & Sound Contrasts",
            [
                {
                    "id": "pron-linking-cv",
                    "title": "Connected Speech · Consonant-to-Vowel Linking",
                    "activities": [
                        _act(
                            "pron-a11-cv-linking",
                            "Spot Consonant-to-Vowel Linking Boundaries",
                            "pronunciation",
                            "single",
                            "In natural connected speech, a final consonant links smoothly onto a following vowel ('an_apple', 'turn_off'). Which phrase contains TWO consonant-to-vowel linking points?",
                            "Recognising linking helps both IELTS Listening comprehension (hearing word boundaries in fast speech) and Speaking fluency.",
                            "look_at_it → /lʊk æt ɪt/ sounds like 'loo-ka-tit'",
                            "Check each adjacent word boundary for [consonant sound] + [vowel sound].",
                            "'take_a look_at' links /k/→/ə/ and /k/→/æ/ across word boundaries.",
                            options=[
                                "take a look at",
                                "big green tree",
                                "cold blue sky",
                            ],
                            answers=["take a look at"],
                        )
                    ],
                },
                {
                    "id": "pron-weak-forms",
                    "title": "Connected Speech · Weak Forms in Listening & Speaking",
                    "activities": [
                        _act(
                            "pron-a12-weak-forms",
                            "Identify Unstressed Schwa (/ə/) Weak Forms",
                            "pronunciation",
                            "single",
                            "Why do IELTS Listening candidates often miss short words like 'for', 'to', 'of', and 'can' in recordings?",
                            "In unstressed positions, function words reduce to weak forms with schwa /ə/ ('for' → /fə/, 'to' → /tə/, 'can' → /kən/). Hearing weak forms accurately prevents missing grammar words.",
                            "I can (/kən/) meet you at (/ət/) five.",
                            "Think about how unstressed vowels change in connected speech.",
                            "Unstressed function words reduce to schwa (/ə/) and blend into surrounding words, making them much shorter and quieter than content words.",
                            options=[
                                "They reduce to short unstressed schwa (/ə/) forms in fast connected speech.",
                                "Speakers delete every preposition from Academic English.",
                                "Function words always carry the loudest stress in a sentence.",
                            ],
                            answers=["They reduce to short unstressed schwa (/ə/) forms in fast connected speech."],
                        )
                    ],
                },
                {
                    "id": "pron-minimal-vowels",
                    "title": "Sound Contrasts · Long vs Short Vowels (/iː/ vs /ɪ/)",
                    "activities": [
                        _act(
                            "pron-a13-vowel-length",
                            "Distinguish /iː/ (sheep, leave, seat) vs /ɪ/ (ship, live, sit)",
                            "pronunciation",
                            "single",
                            "Confusing /iː/ and /ɪ/ can change meaning in IELTS Speaking and Listening ('live' vs 'leave', 'cheap' vs 'chip'). Which pair contrasts /iː/ followed by /ɪ/?",
                            "/iː/ is tense and longer (spread lips: 'leave', 'seat', 'reach'); /ɪ/ is relaxed and shorter ('live', 'sit', 'rich').",
                            "They LEAVE early to LIVE near the coast.",
                            "Find the pair where the first word has long /iː/ and the second has short /ɪ/.",
                            "'reach (/iː/) — rich (/ɪ/)' contrasts the long tense vowel with the short lax vowel.",
                            options=["reach — rich", "bit — sit", "seat — feet"],
                            answers=["reach — rich"],
                        )
                    ],
                },
                {
                    "id": "pron-minimal-consonants",
                    "title": "Sound Contrasts · Final Consonants & -ed/-s Endings",
                    "activities": [
                        _act(
                            "pron-a14-ed-endings",
                            "Master Regular Past -ed Pronunciations (/t/, /d/, /ɪd/)",
                            "pronunciation",
                            "single",
                            "Dropping final consonants or adding an extra syllable to every '-ed' verb ('worked' pronounced as two syllables) blurs past tense in Speaking. Which group is ALL pronounced with an extra /ɪd/ syllable?",
                            "Only verbs ending in /t/ or /d/ sounds add an extra /ɪd/ syllable ('decided', 'created', 'needed'). After voiceless sounds like /k, p, s/ use /t/ ('worked', 'developed'); after voiced sounds use /d/ ('planned', 'moved').",
                            "work-ed = /wɜːkt/ (1 syllable) · de-ci-ded = /dɪˈsaɪ.dɪd/ (3 syllables)",
                            "Check which verbs end in the letter/sound 't' or 'd' before '-ed'.",
                            "'needed, visited, graduated' all end in /d/ or /t/, so all three take the extra /ɪd/ syllable.",
                            options=[
                                "needed, visited, graduated",
                                "worked, developed, helped",
                                "planned, studied, improved",
                            ],
                            answers=["needed, visited, graduated"],
                        )
                    ],
                },
                {
                    "id": "pron-listening-discrimination",
                    "title": "Listening Discrimination · Hearing Corrections & Numbers",
                    "activities": [
                        _act(
                            "pron-a15-listen-discrim",
                            "Listen for Contrastive Stress in Spoken Corrections",
                            "pronunciation",
                            "listening",
                            "Listen to the short recording ('A change of meeting point'). Which place does the speaker stress as the NEW meeting point?",
                            "When speakers correct a plan, they place extra pitch and volume stress on the replacement word ('instead').",
                            "Not Tuesday — THURSDAY instead.",
                            "Listen right before the word 'instead'.",
                            "The speaker stresses 'bookshop' after explaining the theatre entrance is closed.\n\nTranscript: We planned to meet at the theatre, but the entrance is closed. Meet at the bookshop instead.",
                            audio="field-guide.mp3",
                            answers=["bookshop", "the bookshop"],
                            practice="listening",
                        )
                    ],
                },
            ],
        ),
        (
            "p-fluency",
            "Fluency, Connected Delivery & Self-Review",
            [
                {
                    "id": "pron-clusters-finals",
                    "title": "Final Consonant Clusters · Plural -s & Clear Endings",
                    "activities": [
                        _act(
                            "pron-a16-final-clusters",
                            "Record & Self-Review: Audible Final -s and -ed Clusters",
                            "pronunciation",
                            "speaking",
                            "Record yourself reading these Academic sentences aloud, making every final consonant cluster clearly audible without adding extra vowel sounds:\n1. 'Three students discussed their project results.'\n2. 'Public parks attract families and cyclists on weekends.'\nListen back and check the bold final sounds: students, discussed, results, parks, cyclists, weekends.",
                            "Dropping final /s/, /t/, /d/ obscures plural nouns and past verbs during IELTS Speaking.",
                            "results → /rɪˈzʌlts/ (clear /ts/ ending)",
                            "Slow down 10% on the first take so every ending lands cleanly.",
                            "Guided self-review: replay your recording and verify whether each plural '-s' and past '-ed' was clearly audible.",
                            practice="speaking",
                        )
                    ],
                },
                {
                    "id": "pron-connected-repeat",
                    "title": "Listen-and-Repeat · Natural Linking in Full Sentences",
                    "activities": [
                        _act(
                            "pron-a17-connected-repeat",
                            "Record & Self-Review: Smooth Linking & Weak Forms",
                            "pronunciation",
                            "speaking",
                            "Listen to the library audio clip, then record yourself reading this connected sentence smoothly:\n'We_open_at_eight during the week, but the desk_opens_at_nine on Saturdays.'\nFocus on linking 'open_at_eight' and 'desk_opens_at' without choppy word-by-word breaks.",
                            "Smooth linking between words increases perceived fluency without rushing.",
                            "open_at_eight → smooth consonant-to-vowel flow",
                            "Keep 'at' weak (/ət/) while stressing EIGHT and NINE.",
                            "Guided self-review: compare your rhythm and linking flow against the model recording.",
                            audio="library.mp3",
                            practice="speaking",
                        )
                    ],
                },
                {
                    "id": "pron-speaking-part1-fluency",
                    "title": "Guided Speaking · Part 1 Fluency Without Over-Hesitation",
                    "activities": [
                        _act(
                            "pron-a18-part1-fluency",
                            "Record & Self-Review: 3-Sentence Part 1 Answers",
                            "pronunciation",
                            "speaking",
                            "Answer two Part 1 questions in 3 clear sentences each (30–40 seconds total):\n1. 'What kind of accommodation do you live in?'\n2. 'What do you like most about your neighbourhood?'\nRecord your response, play it back, and note your pace, word stress and phrasing.",
                            "Aim for steady, natural pacing with one reason and one concrete detail per answer.",
                            "Direct answer → reason → concrete example.",
                            "Use natural discourse phrases ('Well, actually...', 'What I appreciate most is...') instead of silence.",
                            "Guided self-review: evaluate clarity of word stress, natural intonation, and smooth clause transitions on playback.",
                            practice="speaking",
                        )
                    ],
                },
                {
                    "id": "pron-speaking-part3-fluency",
                    "title": "Guided Speaking · Part 3 Extended Discussion Delivery",
                    "activities": [
                        _act(
                            "pron-a19-part3-fluency",
                            "Record & Self-Review: Balanced Academic Discussion",
                            "pronunciation",
                            "speaking",
                            "Speak for 45–60 seconds answering this Part 3 question: 'Why do many people move from rural areas to large cities, and what challenges does this create?' Record yourself, then self-review your contrastive stress and clause pausing.",
                            "In Part 3, use clear signposting ('On the one hand...', 'However, a major drawback is...') paired with rising/falling intonation to guide the listener.",
                            "On the one hand (↗), cities offer universities and jobs (↘). However (↗), housing costs rise sharply (↘).",
                            "Stress key nouns ('opportunities', 'infrastructure', 'housing') and pause briefly between ideas.",
                            "Guided self-review: listen back for clear signposting intonation, intelligible key vocabulary stress, and steady flow.",
                            practice="speaking",
                        )
                    ],
                },
                {
                    "id": "pron-fluency-self-audit",
                    "title": "Checkpoint · Pronunciation & Fluency Personal Action Plan",
                    "activities": [
                        _act(
                            "pron-a20-self-audit",
                            "Self-Review Reflection & Next Practice Focus",
                            "pronunciation",
                            "reflection",
                            "Review your playback recordings from this pathway. Identify (1) one pronunciation strength you heard clearly, (2) one specific target to improve next (word stress, final consonants, vowel contrast, or thought-group pausing), and (3) one textbook or Speaking practice activity you will try next.",
                            "Honest self-monitoring through playback is one of the fastest ways to build intelligible, confident Academic IELTS Speaking.",
                            "Strength: clear sentence stress on contrasts. Next focus: audible past '-ed' endings in Part 2 stories.",
                            "Be concrete — name exact sounds or stress patterns rather than general comments.",
                            "Self-review saved. Remember: Atlas provides guided self-review and optional AI Speaking feedback with consent, and never treats raw speech-to-text accuracy as an official pronunciation score.",
                        )
                    ],
                },
            ],
        ),
    ]

    units = []
    for uid, utitle, lessons in p_units:
        units.append({"id": uid, "title": utitle, "lessons": lessons})

    return {
        "id": "academic-pronunciation",
        "title": "IELTS Pronunciation & Fluency Pathway (20 Activities)",
        "series": "IELTS Atlas Academic",
        "description": "Twenty structured pronunciation and fluency activities covering word stress, sentence stress, intonation, connected speech, listening discrimination, common sound contrasts, listen-and-repeat, guided speaking, local recording playback, and guided self-review.",
        "version": 1,
        "level": "Foundation to Advanced",
        "band": "4.0–8.0",
        "skills": ["pronunciation", "speaking", "listening"],
        "objectives": [
            "Produce clear primary word stress and meaning-bearing sentence stress",
            "Use natural intonation, thought-group pausing, and connected speech linking",
            "Build self-monitoring habits via recording playback and guided self-review",
        ],
        "minutes": 160,
        "prerequisites": [],
        "source": "Atlas original",
        "units": units,
    }


def build_expanded_v2_courses() -> list[dict[str, Any]]:
    """Create Academic-focused v2 expansions of Foundation, Developing, Intermediate, and Advanced.

    Preserves all v1 content in v1 DB rows while adding coherent Academic preparation units
    (NO General Training letter-writing expansion).
    """
    extra_units: dict[str, dict[str, Any]] = {
        "foundation": {
            "id": "academic-foundations-u2",
            "title": "Foundational Academic Reading, Sentences & Pronunciation",
            "lessons": [
                {
                    "id": "f2-sentence-reading",
                    "title": "Simple Sentences & Foundational Reading",
                    "activities": [
                        _act(
                            "f2-read-campus",
                            "Locate Key Facts in a Short Campus Notice",
                            "reading",
                            "short",
                            "Read the notice: 'New foundation students collect their study timetable from Room 14 on Monday morning. Bring your student ID card.' Which room do students visit? Write ONE word or number.",
                            "Scan for location words like 'Room', 'Hall', or 'Floor' to answer factual questions quickly.",
                            "Meet in Hall B → Hall B.",
                            "Look right after the word 'Room'.",
                            "The notice states 'from Room 14'.",
                            answers=["14", "Room 14"],
                            practice="reading",
                        ),
                        _act(
                            "f2-sent-order",
                            "Build a Clear Subject-Verb-Object Sentence",
                            "grammar",
                            "ordering",
                            "Arrange these parts in standard English word order to make a clear routine sentence.",
                            "Basic English statements follow Subject + Verb + Object + Time.",
                            "Students + read + short articles + every morning.",
                            "Start with the subject ('Many students') and finish with the time phrase.",
                            "Standard SVO + time order: Many students / practise / Academic vocabulary / every evening.",
                            options=[
                                "Many students",
                                "practise",
                                "Academic vocabulary",
                                "every evening.",
                            ],
                            answers=[
                                "Many students",
                                "practise",
                                "Academic vocabulary",
                                "every evening.",
                            ],
                        ),
                        _act(
                            "f2-pron-stress",
                            "Pronunciation Fundamentals · Everyday Study Words",
                            "pronunciation",
                            "speaking",
                            "Read and record these foundational study words in short sentences: LI-brary, TIME-table, STU-dent, COL-lege, EX-er-cise. Listen back and check the first-syllable stress.",
                            "Many common two- and three-syllable study nouns stress the first syllable.",
                            "I study at the LI-brary after COL-lege.",
                            "Keep the stressed first syllable slightly louder and clearer.",
                            "Guided self-review: check whether the first syllable stood out clearly in each word.",
                            practice="speaking",
                        ),
                    ],
                }
            ],
        },
        "developing": {
            "id": "academic-developing-u2",
            "title": "Paragraph Organisation, Academic Task 1 & Guided Essays",
            "lessons": [
                {
                    "id": "d2-para-task1",
                    "title": "Paragraph Structure & Guided Writing Task 1",
                    "activities": [
                        _act(
                            "d2-topic-sentence",
                            "Select the Clear Academic Topic Sentence",
                            "reading",
                            "single",
                            "Which sentence works best as the topic sentence of a paragraph explaining why urban parks benefit students?",
                            "An Academic topic sentence states one clear main idea for the whole paragraph without jumping straight into narrow statistics.",
                            "Topic sentence → explanation → concrete example.",
                            "Choose the sentence that announces the paragraph's central claim clearly.",
                            "The first option states the overarching main idea ('accessible green spaces support both concentration and physical health').",
                            options=[
                                "Accessible urban parks support both student concentration and physical health.",
                                "In 2021, Elm Park planted 42 oak trees near the north gate.",
                                "Parks are nice and I went to one last Sunday.",
                            ],
                            answers=["Accessible urban parks support both student concentration and physical health."],
                            practice="reading",
                        ),
                        _act(
                            "d2-task1-overview",
                            "Guided Academic Writing Task 1 Overview",
                            "writing",
                            "writing",
                            "A bar chart shows library book loans rose from 1,200 in 2018 to 1,900 in 2023, while print newspaper use fell from 800 to 250. Write a 2-sentence introduction and overview (50–70 words).",
                            "Paraphrase the chart subject in sentence 1, then state the two main overall trends in sentence 2 without listing every minor figure.",
                            "Overall, digital borrowing rose steadily whereas print magazine readership declined.",
                            "Use 'Overall,' to signal your overview clearly.",
                            "Self-review checklist: did you paraphrase the topic, contrast the rising book trend with the falling newspaper trend, and keep it objective?",
                            practice="writing",
                        ),
                        _act(
                            "d2-essay-plan",
                            "Guided Essay Structure · Four-Paragraph Academic Plan",
                            "grammar",
                            "ordering",
                            "Order the four core components of a clear IELTS Academic Writing Task 2 essay.",
                            "A coherent Academic essay moves from introduction + thesis → body paragraph 1 → body paragraph 2 → conclusion.",
                            "Introduction → Main argument 1 → Main argument 2 → Conclusion.",
                            "Start by introducing the topic and your position.",
                            "Standard 4-paragraph IELTS Task 2 structure: Introduction & thesis → Body 1 → Body 2 → Conclusion.",
                            options=[
                                "Introduction with paraphrased prompt and clear thesis",
                                "Body paragraph 1: primary argument with explanation and example",
                                "Body paragraph 2: second point or balanced counter-view",
                                "Conclusion summarising the overall position",
                            ],
                            answers=[
                                "Introduction with paraphrased prompt and clear thesis",
                                "Body paragraph 1: primary argument with explanation and example",
                                "Body paragraph 2: second point or balanced counter-view",
                                "Conclusion summarising the overall position",
                            ],
                        ),
                    ],
                }
            ],
        },
        "intermediate": {
            "id": "academic-intermediate-u4",
            "title": "Academic Reading Formats, Complete Task 1 & Speaking Parts 1–3",
            "lessons": [
                {
                    "id": "i2-academic-suite",
                    "title": "Academic Reading, Cohesion & Task 1–2 Integration",
                    "activities": [
                        _act(
                            "i2-matching-headings",
                            "Academic Reading · Matching Paragraph Headings",
                            "reading",
                            "single",
                            "Paragraph: 'Early tidal turbines corroded quickly in saltwater, driving up repair budgets. Over the last decade, however, composite blades and sealed gearboxes have extended service intervals from months to five years.' Which heading best fits?",
                            "Matching Headings tests the main idea of the whole paragraph, not a single detail word.",
                            "Distinguish the core progression (problem → engineering solution) from one minor noun.",
                            "Notice the shift marked by 'however' from corrosion problems to improved durability.",
                            "'Engineering advances that improved turbine durability' captures both the initial problem and the composite-blade solution.",
                            options=[
                                "Engineering advances that improved turbine durability",
                                "Why tidal energy generates more power than solar panels",
                                "The history of ocean shipping routes",
                            ],
                            answers=["Engineering advances that improved turbine durability"],
                            practice="reading",
                        ),
                        _act(
                            "i2-cohesion-connectors",
                            "Coherence & Cohesion · Precise Logical Linkers",
                            "grammar",
                            "single",
                            "Complete the Academic paragraph: 'Remote monitoring lowers inspection costs. ___, rural clinics can diagnose routine conditions without transferring patients long distances.'",
                            "Choose linkers that match the exact logical relationship (addition, consequence, contrast, concession).",
                            "Cause → 'Consequently,' / Addition → 'Moreover,' / Contrast → 'Conversely,'",
                            "The second sentence states a practical result of remote monitoring.",
                            "'Consequently' signals a direct logical result.",
                            options=["Consequently", "Nevertheless", "Conversely"],
                            answers=["Consequently"],
                        ),
                        _act(
                            "i2-speaking-p3",
                            "Speaking Parts 1–3 · Developing Abstract Explanations",
                            "speaking",
                            "speaking",
                            "Answer this Speaking Part 3 question in 45 seconds: 'How has online learning changed the way university students collaborate?' Give a clear general trend, one advantage, and one limitation.",
                            "Part 3 rewards abstract explanation, comparison, and clear signposting rather than personal stories alone.",
                            "Overall, shared documents make teamwork faster; however, spontaneous debate can feel harder on video calls.",
                            "Record yourself and check your contrastive stress and pacing.",
                            "Guided self-review: check whether you addressed collaboration broadly, offered both benefit and limitation, and spoke with clear stress.",
                            practice="speaking",
                        ),
                    ],
                }
            ],
        },
        "advanced": {
            "id": "academic-advanced-u2",
            "title": "Complex Academic Synthesis, Visual Precision & Targeted Remediation",
            "lessons": [
                {
                    "id": "a2-synthesis",
                    "title": "Complex Passages, Hedged Arguments & Remediation",
                    "activities": [
                        _act(
                            "a2-ynng-claim",
                            "Academic Reading · Writer's Claims (YES / NO / NOT GIVEN)",
                            "reading",
                            "ynng",
                            "Extract: 'While micro-credentials can accelerate mid-career reskilling, there is as yet little longitudinal evidence that they replace the broader analytical grounding of a multi-year degree.'\n\nClaim: The writer argues that micro-credentials have already proven superior to full university degrees.",
                            "YES/NO/NOT GIVEN checks the writer's viewpoint rather than bare facts. Watch carefully for hedging ('little longitudinal evidence').",
                            "'Little evidence that X' contradicts 'proven superior'.",
                            "Compare 'little longitudinal evidence that they replace' with 'already proven superior'.",
                            "The claim directly contradicts the writer's cautious stance → No.",
                            options=["Yes", "No", "Not Given"],
                            answers=["No"],
                            practice="reading",
                        ),
                        _act(
                            "a2-data-precision",
                            "Precise Visual-Data Synthesis (Task 1 Band 7+)",
                            "vocabulary",
                            "vocabulary",
                            "Which phrase accurately synthesises a figure that rose from 14% to 43% over ten years?",
                            "Band 7+ Task 1 descriptions combine exact figures with natural proportional framing ('just over threefold', 'nearly tripled').",
                            "14% → 43% is roughly 3× (14 × 3 = 42).",
                            "Check the ratio between 14 and 43.",
                            "'Roughly tripled, climbing from 14% to 43%' gives both an accurate proportional frame and exact data.",
                            options=[
                                "roughly tripled, climbing from 14% to 43%",
                                "halved dramatically to 43%",
                                "remained essentially static at 43%",
                            ],
                            answers=["roughly tripled, climbing from 14% to 43%"],
                            word="approximately",
                        ),
                        _act(
                            "a2-argument-essay",
                            "Advanced Argument Development & Targeted Weakness Check",
                            "writing",
                            "writing",
                            "Write a focused 120–150 word Task 2 body paragraph evaluating whether public research funding should prioritise applied medical research over pure theoretical science. Include a hedged concession, a reasoned counter-argument, and a concrete example.",
                            "Strong C1 body paragraphs avoid sweeping claims by pairing concession ('Admittedly...') with concrete causal reasoning.",
                            "Admittedly, applied medical trials yield faster clinical benefits; nevertheless, breakthroughs such as MRI imaging originated in pure physics.",
                            "Review your paragraph for article accuracy, subject-verb agreement, and formal register.",
                            "Guided self-review: verify clear topic sentence, hedged concession, reasoned evidence, and cohesive closing link. Launch a full Writing session for optional AI feedback.",
                            practice="writing",
                        ),
                    ],
                }
            ],
        },
    }

    expanded: list[dict[str, Any]] = []
    for name in ("foundation", "developing", "intermediate", "advanced"):
        base = json.loads((COURSES_V1 / f"{name}.json").read_text())
        v2 = json.loads(json.dumps(base))
        v2["version"] = 2
        v2["minutes"] = int(v2["minutes"]) + 25
        if "pronunciation" not in v2["skills"] and name == "foundation":
            v2["skills"].append("pronunciation")
        v2["units"].append(extra_units[name])
        expanded.append(v2)
    return expanded


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    reports_dir = DERIVED_ROOT / "reports"
    reports_dir.mkdir(parents=True, exist_ok=True)

    packages: list[tuple[str, dict[str, Any]]] = [
        ("academic-grammar.json", build_grammar_30()),
        ("academic-vocabulary.json", build_academic_vocabulary()),
        ("academic-pronunciation.json", build_pronunciation_20()),
    ]
    for c in build_expanded_v2_courses():
        packages.append((f"{c['id']}-v2.json", c))

    summary = []
    for fname, pkg in packages:
        (OUT_DIR / fname).write_text(json.dumps(pkg, indent=2, ensure_ascii=False) + "\n")
        units = pkg["units"]
        lessons = [l for u in units for l in u["lessons"]]
        acts = [a for l in lessons for a in l["activities"]]
        summary.append(
            {
                "file": f"courses/academic/{fname}",
                "id": pkg["id"],
                "version": pkg["version"],
                "units": len(units),
                "lessons": len(lessons),
                "activities": len(acts),
                "objective": sum(1 for a in acts if "answers" in a),
                "selfReview": sum(1 for a in acts if "answers" not in a),
            }
        )

    (reports_dir / "academic-curriculum-report.json").write_text(json.dumps(summary, indent=2))
    (reports_dir / "language-foundations-report.json").write_text(
        json.dumps(
            {
                "grammarLessons": next(x["lessons"] for x in summary if x["id"] == "academic-grammar"),
                "grammarActivities": next(x["activities"] for x in summary if x["id"] == "academic-grammar"),
                "vocabularyLessons": next(x["lessons"] for x in summary if x["id"] == "academic-vocabulary"),
                "vocabularyActivities": next(x["activities"] for x in summary if x["id"] == "academic-vocabulary"),
                "pronunciationActivities": next(x["activities"] for x in summary if x["id"] == "academic-pronunciation"),
                "expandedCoreProgrammesV2": [x for x in summary if x["version"] == 2],
            },
            indent=2,
        )
    )
    (reports_dir / "academic-curriculum-report.md").write_text(
        "# Private Academic Curriculum Report (Phase 9.6)\n\n"
        + "\n".join(
            f"- `{x['id']}` v{x['version']}: {x['units']} units, {x['lessons']} lessons, {x['activities']} activities ({x['objective']} objective, {x['selfReview']} self-review)"
            for x in summary
        )
        + "\n"
    )
    (reports_dir / "language-foundations-report.md").write_text(
        "# Private Language Foundations Report (Phase 9.6)\n\n"
        "- Academic Grammar: **30 structured lessons** (60 activities) across 6 units covering all 18 core IELTS Academic grammar areas.\n"
        "- Academic Vocabulary: **12 structured lessons** (24 activities) across 4 units grounded in verified exact-match BlackTim/WordNet entries with CEFR provenance & FSRS selection links.\n"
        "- Pronunciation & Fluency: **20 structured activities** across 4 units covering all 10 required areas with local microphone playback, preserved experimental mobile notice, and explicit guided self-review.\n"
    )
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
