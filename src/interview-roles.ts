// Interview content for the five built-in roles, drawn from real UK job adverts (research/interview-roles.md).
// Employers are made up so the tutor never pretends to be a real company.
import type { InterviewRole, Question } from './interview'
import type { Level, RoleId } from './scenarios'

const all: Level[] = ['junior', 'mid', 'senior']
const early: Level[] = ['junior', 'mid']
const later: Level[] = ['mid', 'senior']

const q = (type: Question['type'], levels: Level[], text: string): Question => ({ type, levels, text })

export const roles: Record<RoleId, InterviewRole> = {
  'consumer-insight': {
    id: 'consumer-insight',
    interviewer: 'Head of Consumer Insight',
    employer: 'Northfield Foods, a UK food and drink company with brands in most supermarkets',
    job: `- Turn consumer and shopper data into insight that shapes brand, innovation and marketing decisions.
- Run research end to end: write the brief, choose the method, manage the agency, analyse the results and present the story.
- Mix quantitative work (surveys, segmentation, brand tracking, concept and pack tests) with qualitative work (focus groups, interviews, ethnography).
- Use market and panel data (Kantar Worldpanel, NielsenIQ or Circana sales data, social listening) to size opportunities and track brand health.
- Methods include brand tracking, segmentation, concept and pack tests, pricing research and conjoint, depth interviews, in-home usage tests and social listening.
- Tools: Excel and PowerPoint every day, survey platforms such as Qualtrics, often SPSS, Q or Displayr, sometimes SQL, Tableau or Power BI.
- Work with brand managers, innovation, sales and the leadership team, and with research agencies.`,
    levels: {
      junior: 'At junior level they support projects: questionnaire drafts, data checks, charts, desk research and first-cut reports.',
      mid: 'At mid-level they run projects end to end, own a brand or category, manage agencies and budgets, and present recommendations.',
      senior:
        'At senior level they set the insight plan for a business unit, choose the research programme and budget, influence directors, and may manage analysts.',
    },
    strong:
      'starting from the business question before the method, a sound method with its limits stated, turning data into a clear "so what" story, and evidence of insight changing a business decision.',
    questions: [
      q('motivation', all, 'Why consumer insight, and why a food and drink company rather than an agency?'),
      q('motivation', all, 'Tell me about a brand whose marketing you admire, and what you think it understands about its consumers.'),
      q('motivation', later, "What's drawn you to this role at this point in your career?"),
      q('motivation', early, 'What first got you interested in why people buy what they buy?'),
      q('competency', all, 'Tell me about a time you turned a lot of data into one clear message for people who were not analysts.'),
      q('competency', all, 'Tell me about a time your findings were not what the stakeholder wanted to hear. What did you do?'),
      q('competency', early, 'Tell me about a research or analysis project you did at university or work. What was your part in it?'),
      q('competency', early, 'Tell me about a time you spotted a mistake in some data or a piece of work. What did you do?'),
      q('competency', later, 'Give me an example of insight you produced that changed a business decision. What changed, and how do you know?'),
      q('competency', later, 'Tell me about a time you managed a research agency. How did you get the best out of them?'),
      q('competency', ['senior'], 'Tell me about a time you had to choose between several requests for research with a limited budget. How did you decide?'),
      q('competency', ['senior'], 'How have you built a team or business that actually uses insight, rather than just receiving it?'),
      q('technical', all, 'How would you design a survey to understand why people stopped buying one of our brands? What would you watch out for?'),
      q('technical', all, 'When would you use qualitative research rather than quantitative, and how would you combine them?'),
      q('technical', early, "What's the difference between a statistically significant result and a meaningful one? How would you explain it to a brand manager?"),
      q('technical', later, 'How would you run a segmentation study, and how would you make sure the business actually uses the segments?'),
      q('technical', later, 'How do you judge whether an agency sample and questionnaire are good enough to trust the results?'),
      q('case', all, 'Sales of our cereal bar are down eight per cent this year while the category is flat. How would you find out why?'),
      q('case', all, 'The innovation team wants to launch a plant-based version of a best-seller. What research would you recommend before launch, and what would you need to see to say go?'),
      q('case', later, 'Our new flavour launched three months ago and sales are well below forecast. Plan the research you would do.'),
      q('case', later, 'Our brand tracker shows awareness rising but purchase falling. What could explain that, and what would you do next?'),
      q('case', ['senior'], "You've got a research budget of two hundred thousand pounds for next year across four brands. How would you plan it?"),
      q('commercial', all, "What's one big change in how UK shoppers buy food at the moment, and what would it mean for a company like ours?"),
      q('commercial', all, 'How do you think the cost of living has changed what people put in their trolley?'),
      q('commercial', later, 'How would you show the return on what a business spends on insight?'),
      q('commercial', ['senior'], 'Where do you see AI changing consumer insight over the next few years, and where should we be careful?'),
    ],
  },

  'market-research': {
    id: 'market-research',
    interviewer: 'Research Director',
    employer: 'Brightline Research, a London market research agency working for brands, retailers and public sector clients',
    job: `- Deliver quantitative and qualitative research projects for clients, from proposal to final debrief.
- Write questionnaires and discussion guides, brief fieldwork and the data team, link-test scripts, check data, and keep three or four projects on time and on budget at once.
- Follow the Market Research Society Code of Conduct on consent, data and fair reporting.
- Analyse results in Excel and tools such as SPSS, Q or Displayr, write reports and present findings to clients.
- Day to day client contact: understanding the brief, updating on progress and handling changes.
- Work on trackers, ad tests, brand health, customer satisfaction and ad hoc studies, online and face to face.
- Help write proposals and spot opportunities for follow-up work.`,
    levels: {
      junior: 'At junior level (research executive) they support projects: questionnaire drafts, script checks, data tables, charts and parts of reports.',
      mid: 'At mid-level (senior research executive or research manager) they run projects and day to day client relationships, write proposals and guide juniors.',
      senior:
        'At senior level (associate director) they lead accounts, win and grow business, own the thinking in proposals and debriefs, and manage a team.',
    },
    strong:
      'rigour and attention to detail, being organised under deadlines, client focus, clear writing and storytelling, and understanding which method answers which question.',
    questions: [
      q('motivation', all, 'Why agency-side research rather than working in-house at a brand?'),
      q('motivation', all, 'What kind of research projects do you enjoy most, and why?'),
      q('motivation', early, 'What do you think a research executive actually does day to day?'),
      q('motivation', later, 'What would you want to have achieved in your first year here?'),
      q('competency', all, 'Tell me about a time you had several deadlines at once. How did you prioritise?'),
      q('competency', all, 'Tell me about a time you found an error late in a project. What did you do?'),
      q('competency', early, 'Tell me about a time you had to explain something complicated simply.'),
      q('competency', early, 'Tell me about a piece of work you are proud of, and why.'),
      q('competency', later, 'Tell me about a difficult client or stakeholder you managed. What made it difficult, and what did you do?'),
      q('competency', later, 'Tell me about a time a client challenged your findings in a debrief. How did you respond?'),
      q('competency', later, 'Tell me about a time a project went over time or budget. What happened, and what did you learn?'),
      q('competency', ['senior'], 'Tell me about a proposal you wrote that won work. What made it win?'),
      q('competency', ['senior'], 'How have you developed someone junior in your team?'),
      q('technical', all, 'What makes a bad survey question? How would you fix this one: "How much do you love our new app?"'),
      q('technical', all, 'A client wants a nationally representative sample of a thousand UK adults. What does that mean, and how would you get it?'),
      q('technical', early, 'What checks would you do on a survey dataset before you start analysing it?'),
      q('technical', later, "How would you choose between an online survey, focus groups and in-depth interviews for a client's brief?"),
      q('technical', later, 'What is weighting, and when could it cause problems?'),
      q('case', all, 'A supermarket client wants to know why customers are leaving for a discounter. How would you design the research?'),
      q('case', all, 'A client wants results in two weeks, but the right study needs five. What would you do?'),
      q('case', later, "A tracker you run shows a big drop in a client's brand score this wave. The client is worried. How do you handle it?"),
      q('case', ['senior'], 'A charity client has a small budget and wants to understand younger donors. What would you propose?'),
      q('commercial', all, 'What research have you seen in the news recently, and what did you think of it?'),
      q('commercial', all, 'How do you think AI and synthetic data will change market research?'),
      q('commercial', later, 'How does an agency make money on a project, and what eats into the margin?'),
      q('commercial', ['senior'], 'How would you grow an existing client account?'),
      q('case', ['senior'], 'Outline a proposal for a charity that wants to understand why regular donors stop giving.'),
    ],
  },

  'data-analyst': {
    id: 'data-analyst',
    interviewer: 'Analytics Manager',
    employer: 'Kestrel Home, a UK online retailer selling furniture and homeware',
    job: `- Answer business questions with data: pull, clean and analyse it, and explain what it means.
- Write SQL against the data warehouse (BigQuery or Snowflake), often Python or R for analysis, and build dashboards and reports in Power BI, Tableau or Looker.
- Use cohort analysis, segmentation and churn analysis, and increasingly AI tools to speed up the routine work.
- Define and track KPIs such as conversion, average order value, retention and return rates, and explain why they move.
- Analyse A/B tests and campaigns, and support forecasting.
- Check data quality and document definitions so numbers agree across teams.
- Work with marketing, trading, operations, finance and product teams, and with data engineers.`,
    levels: {
      junior: 'At junior level they write SQL queries, maintain reports and dashboards, and do well-defined analysis with guidance.',
      mid: 'At mid-level they own analysis end to end, scope vague questions, build dashboards people rely on and make recommendations.',
      senior:
        'At senior level they lead analytical projects, set standards and data definitions, mentor analysts, and advise senior leaders on what to do.',
    },
    strong:
      'solid SQL and statistics, structured problem solving, checking data before trusting it, and explaining results in business terms with a clear recommendation.',
    questions: [
      q('motivation', all, 'What do you enjoy about working with data?'),
      q('motivation', all, 'Why would you like to work as an analyst at an online retailer?'),
      q('motivation', early, 'How have you been building your data skills recently?'),
      q('motivation', later, 'What kind of analytics team do you do your best work in?'),
      q('competency', all, 'Tell me about an analysis you did from start to finish. What was the question, and what did you find?'),
      q('competency', all, 'Tell me about a time you found a problem in the data. How did you deal with it?'),
      q('competency', early, 'Tell me about a time you had to learn a new tool or skill quickly.'),
      q('competency', early, 'Tell me about a time you had to explain a number to someone who was not technical.'),
      q('competency', later, 'Tell me about a time someone asked for a report, but you thought they needed something different. What did you do?'),
      q('competency', later, 'Tell me about a dashboard or report you built that people actually used. How did you know?'),
      q('competency', ['senior'], 'Tell me about a time your analysis led to a big decision. How did you get leaders to act on it?'),
      q('competency', later, 'Tell me about a time the request you were given was vague. What did you do?'),
      q('competency', ['senior'], 'How have you improved the way a team works with data, for example standards, definitions or reviews?'),
      q('technical', all, 'How would you find our top ten customers by spend last year in SQL? Talk me through it.'),
      q('technical', all, "What's the difference between a left join and an inner join, and when would the choice change your answer?"),
      q('technical', early, 'How would you handle missing values or duplicates in a dataset?'),
      q('technical', early, "What's the difference between WHERE and HAVING in SQL?"),
      q('technical', all, 'A number on a dashboard looks wrong. What do you check first?'),
      q('technical', later, 'How would you find the top three products by revenue in each region? Talk me through the query.'),
      q('technical', later, 'We ran an A/B test on the checkout page and conversion went up from three per cent to three point two. How would you decide if it is real?'),
      q('technical', later, 'How would you design a dashboard for the trading team? What would go on it and what would you leave off?'),
      q('case', all, 'Conversion on the website dropped fifteen per cent last week. How would you find out why?'),
      q('case', all, 'The marketing team says their email campaign drove an increase in sales. How would you check?'),
      q('case', later, 'Returns are rising and the finance team is worried. How would you approach the analysis?'),
      q('case', ['senior'], "We're launching next-day delivery in a new region. What KPIs would you set, and how would you set the targets?"),
      q('case', ['senior'], 'Two teams report different revenue numbers for the same month. How would you sort it out, and stop it happening again?'),
      q('commercial', all, 'Which numbers do you think matter most for an online retailer, and why?'),
      q('commercial', all, 'How could we use data to keep customers coming back?'),
      q('commercial', later, 'How would you decide which analysis requests to do first when everyone says theirs is urgent?'),
      q('commercial', ['senior'], 'Where do you think AI tools fit into an analytics team, and what are the risks?'),
    ],
  },

  'commercial-insights': {
    id: 'commercial-insights',
    interviewer: 'Commercial Insight Manager',
    employer: 'Meadowgate, a UK grocery retailer with stores and an online shop',
    job: `- Analyse sales, pricing, promotions, ranging and customer data to find ways to grow sales and profit.
- Use EPOS and loyalty card data, market data (NielsenIQ, Circana or Kantar) and supplier data to explain performance and share.
- Evaluate promotions and price changes against a baseline or control: uplift, cannibalisation, halo effects and return on investment.
- Build weekly and period performance reports and dashboards, and explain the drivers behind the numbers.
- Tools: advanced Excel, SQL, Power BI or Tableau, sometimes Python or R.
- Work with buyers, category managers, finance, marketing and suppliers, and present to commercial leaders.`,
    levels: {
      junior: 'At junior level they run regular reporting, pull data, and support category teams with analysis they are given.',
      mid: 'At mid-level they own a category or area, lead promotion and pricing evaluations, and make recommendations to buyers.',
      senior:
        'At senior level they shape commercial strategy, lead the insight agenda with heads of category and directors, and manage analysts.',
    },
    strong:
      'commercial awareness, knowing the levers of retail (volume, price, mix, promotion, range, distribution), thinking about what is truly incremental, numbers they can put a value on, and short decision-ready recommendations framed as profit and sales impact.',
    questions: [
      q('motivation', all, 'Why commercial insight, and why retail?'),
      q('motivation', all, 'Which UK retailer do you think is doing well at the moment, and why?'),
      q('motivation', early, 'What do you think the difference is between commercial insight and pure data analysis?'),
      q('motivation', later, 'What sort of commercial impact do you want to have in your next role?'),
      q('competency', all, 'Tell me about a time your analysis helped someone make a commercial decision.'),
      q('competency', all, 'Tell me about a time you had to work to a tight deadline with lots of data.'),
      q('competency', early, 'Tell me about a time you used numbers to persuade someone.'),
      q('competency', early, 'Tell me about a time you had to work with someone very different from you.'),
      q('competency', later, 'Tell me about a time you challenged a buyer, manager or supplier with data. How did it go?'),
      q('competency', later, 'How have you made a regular report useful rather than ignored?'),
      q('competency', later, 'Tell me about a time you found an opportunity nobody had asked you to look for.'),
      q('competency', ['senior'], 'Tell me about the biggest commercial result your work has led to. How much was it worth, and how do you know?'),
      q('competency', ['senior'], 'Tell me about a time you had to win over a sceptical senior stakeholder.'),
      q('technical', all, 'How would you measure whether a "buy one get one free" promotion was worth running?'),
      q('technical', all, "What's the difference between sales value, volume and margin, and why does it matter which one we look at?"),
      q('technical', early, 'Which Excel functions do you use most, and what for?'),
      q('technical', later, 'What is price elasticity, and how would you estimate it from our data?'),
      q('technical', later, "What's the difference between EPOS data and consumer panel data, and when would you use each?"),
      q('technical', later, 'How would you use loyalty card data to understand who is buying a category?'),
      q('case', all, "Our crisps category is losing market share while our sales are still growing. What's going on, and what would you look at?"),
      q('case', all, 'A supplier offers extra funding to promote their product every other week. How would you evaluate the offer?'),
      q('case', later, 'Sales in a category are up eight per cent but profit is down. Where do you look?'),
      q('case', later, 'We want to cut the range in one category by twenty per cent. How would you decide which products to remove?'),
      q('case', ['senior'], 'A buyer wants to delist the second-best-selling product in a category to make room for a new brand. How would you advise them with data?'),
      q('case', ['senior'], 'A discounter is opening near ten of our stores. How would you assess the risk and plan a response?'),
      q('commercial', all, 'How are discounters and online shopping changing the UK grocery market?'),
      q('commercial', all, 'What pressures do you think retailers are under right now?'),
      q('commercial', later, 'How do retailers and suppliers each make money from a promotion?'),
      q('commercial', later, 'What do inflation and the growth of own-label mean for branded suppliers?'),
      q('commercial', ['senior'], 'If you ran our commercial insight team, what would you change in your first ninety days?'),
    ],
  },

  'customer-strategy': {
    id: 'customer-strategy',
    interviewer: 'Head of Customer Strategy',
    employer: 'Copperleaf Energy, a UK energy and broadband supplier with two million customers',
    job: `- Use customer data and insight to plan how the business attracts, keeps and grows its customers.
- Build and use customer segments, personas and journey maps to target marketing and improve experience.
- Plan, run and evaluate CRM campaigns across email, app, SMS and direct mail, with A/B tests and holdout groups to measure incremental uplift.
- Decide where promotions and win-back offers pay back, using acquisition cost, payback and lifetime value.
- Track customer KPIs such as acquisition cost, retention, churn, lifetime value and NPS, and explain what drives them.
- Write briefs and business cases, and coordinate agencies, creative, data and product teams.
- Tools: Excel and PowerPoint, CRM platforms such as Salesforce Marketing Cloud or Braze, Google Analytics, sometimes SQL or Power BI.`,
    levels: {
      junior: 'At junior level (executive) they run campaign reporting, set up and check campaigns, and support segment and journey work.',
      mid: 'At mid-level they own a part of the customer lifecycle, plan campaigns and tests, and recommend where to invest.',
      senior:
        'At senior level they set customer strategy and budgets, lead cross-team programmes on retention or growth, and report to the leadership team.',
    },
    strong:
      'starting from customer needs and the value of each segment, measurement discipline with control groups and incrementality, linking activity to KPIs such as churn and lifetime value, and turning insight into a clear plan with owners.',
    questions: [
      q('motivation', all, 'Why customer strategy and marketing, and why a utility company?'),
      q('motivation', all, "Tell me about a brand that you think treats its customers really well. What does it do?"),
      q('motivation', early, 'What do you think makes a marketing email worth opening?'),
      q('motivation', later, 'Which part of the customer lifecycle do you find most interesting, and why?'),
      q('competency', all, 'Tell me about a time you used data or feedback to improve something for customers.'),
      q('competency', all, 'Tell me about a time you worked with several teams to get something done.'),
      q('competency', early, 'Tell me about a time you organised something with lots of moving parts.'),
      q('competency', all, 'Tell me about a test or campaign that failed. What did you learn?'),
      q('competency', later, "Tell me about a time you influenced a team you didn't manage."),
      q('competency', later, 'Tell me about a campaign or test you ran. What was the result, and what did you do with it?'),
      q('competency', later, 'Tell me about a time you had to make a case for budget or resources.'),
      q('competency', ['senior'], 'Tell me about a strategy you set that changed how a business treats its customers.'),
      q('competency', ['senior'], 'Tell me about a time you had to align senior people with different priorities.'),
      q('technical', all, 'How would you segment our customers, and what would you use each segment for?'),
      q('technical', all, 'How would you set up a test to see if a new welcome email reduces early cancellations?'),
      q('technical', early, 'What would you look at to judge whether an email campaign worked?'),
      q('technical', later, 'What is customer lifetime value, and how would you use it to decide what to spend on acquiring customers?'),
      q('technical', later, "What's the difference between a campaign's response rate and its incremental uplift?"),
      q('technical', later, 'NPS went down five points this quarter. How would you work out why?'),
      q('case', all, 'Too many customers leave us when their fixed deal ends. How would you reduce that?'),
      q('case', all, 'We want more customers to add broadband to their energy account. How would you approach it?'),
      q('case', later, 'Marketing wants to spend more on new customers, finance wants to cut costs. You have one budget. How would you decide?'),
      q('case', ['senior'], 'Build me a one-year plan to raise retention by three points. Where would you start?'),
      q('commercial', all, 'What do you think UK energy customers care about most right now?'),
      q('commercial', all, 'How should a company use customer data without customers feeling uncomfortable?'),
      q('commercial', later, 'How would you decide whether a twenty per cent discount for lapsed customers is worth it?'),
      q('commercial', later, 'Is it better to spend money keeping customers or winning new ones? When would the answer change?'),
      q('commercial', ['senior'], 'How would you measure whether a customer strategy is working, a year in?'),
    ],
  },
}
