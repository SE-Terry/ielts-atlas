// Fixed synthetic benchmark workloads (written for IELTS Atlas; no licensed or learner text).
// The same five inputs are used for every local-model configuration so that measurements compare
// configurations, not workloads.

export type BenchWorkload =
  | { id: string; kind: "writing"; module: "Academic" | "General Training"; task: 1 | 2; question: string; response: string }
  | { id: string; kind: "speaking"; part: 1 | 2 | 3; question: string; durationSeconds: number; transcript: string };

const task2 = `Some people believe that governments should spend money on public transport rather than building new roads. In my opinion, investing in public transport is the better choice, although roads remain necessary in some areas.

Firstly, public transport can carry far more people than private cars. A single train can move hundreds of commuters, which reduces traffic jams in big cities. For example, after Hanoi opened its first metro line, many office workers stopped driving to work. Moreover, buses and trains produce less pollution per passenger, so cities that invest in them often have cleaner air.

On the other hand, there are places where new roads are essential. Rural areas often has few passengers, so a bus service would be expensive and rarely used. In addition, goods are usually delivered by lorries, and without good roads the economy could suffer. Therefore governments cannot stop building roads completely.

However, I think the advantages of public transport outweight these problems. Roads quickly fill with new cars, so building more of them only solves congestion for a short time. Public transport also helps people who cannot drive, such as elderly people and students, to travel independently.

In conclusion, while roads are still needed for rural communities and trade, governments should spend most of their transport budget on public transport because it reduces congestion and pollution and serves more citizens.`;

const longTask2 = `It is often argued that university education should be free for every student, while others believe that students should pay at least part of the cost because they will benefit personally from their degree. This essay will discuss both views before explaining why I think a mixed system is the fairest solution.

On the one hand, there are strong reasons to make higher education free. The most important one is equality of opportunity. When tuition fees are high, talented young people from poor families may decide not to apply, even if they could become excellent doctors, engineers or teachers. As a result, the country loses skills that it badly needs. Furthermore, graduates usually earn higher salaries and therefore pay more tax during their working lives, so the government gets back much of the money it spends. Countries such as Germany and Finland have shown that free tuition can coexist with a strong economy.

On the other hand, supporters of tuition fees point out that a degree mainly benefits the person who earns it. A graduate in law or finance may earn several times more than a factory worker, so it seems unfair that the worker's taxes pay for the lawyer's education. In addition, when education is completely free, some students choose courses without thinking carefully and drop out after one or two years, which wastes public money. Fees, they argue, make students more responsible and give universities more money to improve their teaching and facilities.

In my view, both sides make valid points, but neither extreme is ideal. A fully free system is very expensive and can encourage waste, whereas a system based only on fees excludes many capable students. I believe the best approach is a combination of low fees, generous scholarships for students from low-income families, and loans that are repaid only when graduates earn above a certain salary. For instance, in Australia graduates repay their loans through the tax system, and the amount depends on their income, so nobody is forced to pay when they cannot afford it.

Such a system has several advantages. Firstly, it keeps the door open for poorer students, because they do not need any money at the beginning of their studies. Secondly, it asks graduates who benefit financially to contribute to the cost of their education. Finally, it gives universities a stable income without placing the whole burden on taxpayers.

In conclusion, although free university education is an attractive idea and tuition fees have some logic, I am convinced that a balanced model of low fees, scholarships and income-based loans is the fairest and most sustainable way to fund higher education.`;

const academicTask1 = `The bar chart compares the percentage of households in three cities that used public transport, private cars and bicycles as their main way of commuting in 2010 and 2020.

Overall, the use of public transport and bicycles increased in all three cities over the decade, while the proportion of people driving to work fell. Riverton had the highest share of public transport users in both years.

In 2010, cars were the most common choice in Lakeside and Hillford, at around 55% and 48% respectively, whereas in Riverton only 35% of households drove. By 2020, these figures had dropped to roughly 40% in Lakeside and 37% in Hillford, and to just over a quarter in Riverton.

Public transport use rose in every city. In Riverton it grew from 45% to 52%, and Lakeside saw a smaller increase, from 30% to 38%. Hillford's figure went up most sharply, nearly doubling from 20% to 39%.

Cycling remained the least popular option, but it became more common everywhere, especially in Hillford, where it climbed from 12% to 24%.`;

const gtTask1 = `Dear Mr Patel,

I am writing to complain about the washing machine I bought from your store on 3 March, and to ask you to replace it or give me a full refund.

The machine was delivered on time and at first it worked well. However, after only two weeks it started making a very loud noise during the spin cycle, and last Saturday water leaked all over my kitchen floor. I had to stop the machine in the middle of a wash and dry the floor myself, which took more than an hour. Fortunately nothing else was damaged, but I am worried that the leak could damage the floor if it happens again.

I telephoned your customer service line twice, but each time I was told that a technician would call me back, and nobody has contacted me so far. As the machine is still under the one-year guarantee, I believe I am entitled to a replacement.

I would be grateful if you could arrange for a new machine to be delivered next week, or alternatively refund the full price of 450 pounds. I have attached a copy of my receipt.

I look forward to hearing from you soon.

Yours sincerely,
Linh Tran`;

const speakingTranscript = `Okay, so I'd like to talk about a teacher who influenced me a lot, and that's my English teacher in high school, Mrs Hoa. She taught us for, um, three years, from grade ten to grade twelve. I think what made her special was that she never just followed the textbook. She always brought, like, newspaper articles or songs into the lesson, and she asked us to discuss them in groups. At first I was quite shy and I didn't want to speak, because I was afraid of making mistakes. But she, she always said that mistakes are part of learning, and she never laughed at us. So gradually I became more confident. Uh, one thing I remember very clearly is when she organised a small debate competition in our class. I was in the team that had to argue that students should wear uniforms, which I actually didn't agree with, so it was really challenging. I had to prepare a lot and look up many new words. In the end our team didn't win, but she told me that my arguments were very logical, and that really motivated me. I think because of her I decided to study English more seriously, and now I'm preparing for the IELTS exam so that I can study abroad. So yeah, she had a big influence on my life, not only my English but also how I think about learning in general.`;

export const BENCH_WORKLOADS: BenchWorkload[] = [
  {
    id: "academic-task2",
    kind: "writing",
    module: "Academic",
    task: 2,
    question: "Some people think governments should spend money on public transport rather than on building new roads. To what extent do you agree or disagree?",
    response: task2,
  },
  {
    id: "academic-task1",
    kind: "writing",
    module: "Academic",
    task: 1,
    question:
      "The chart below shows the main way households in three cities travelled to work in 2010 and 2020. Summarise the information by selecting and reporting the main features, and make comparisons where relevant.",
    response: academicTask1,
  },
  {
    id: "general-task1",
    kind: "writing",
    module: "General Training",
    task: 1,
    question:
      "You recently bought a household appliance from a shop, but it has stopped working properly. Write a letter to the shop manager. In your letter: describe the problem, explain what you have done about it so far, say what you would like the manager to do.",
    response: gtTask1,
  },
  {
    id: "long-task2",
    kind: "writing",
    module: "Academic",
    task: 2,
    question:
      "Some people believe that university education should be free for all students, while others think students should pay for it themselves. Discuss both views and give your own opinion.",
    response: longTask2,
  },
  {
    id: "speaking-part2",
    kind: "speaking",
    part: 2,
    question: "Describe a teacher who has influenced you. You should say: who this teacher was, what subject they taught, what was special about them, and explain how they influenced you.",
    durationSeconds: 118,
    transcript: speakingTranscript,
  },
];
