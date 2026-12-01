export interface Episode {
  id: string;
  name: string;
  start: string;
  end: string;
  blurb: string;
}

export const EPISODES: Episode[] = [
  {
    id: "gulf-1990",
    name: "1990 Gulf War oil spike",
    start: "1990-08-01",
    end: "1990-10-11",
    blurb: "Oil jumped after Iraq invaded Kuwait. Most of today's funds were not listed yet.",
  },
  {
    id: "gfc-2008",
    name: "2008 financial crisis",
    start: "2008-09-15",
    end: "2009-03-09",
    blurb: "From the Lehman weekend to the March 2009 low.",
  },
  {
    id: "covid-2020",
    name: "2020 COVID crash",
    start: "2020-02-19",
    end: "2020-03-23",
    blurb: "From the pre-COVID peak to the March low.",
  },
  {
    id: "fed-hikes-2022",
    name: "2022 Fed hikes",
    start: "2022-01-03",
    end: "2022-10-14",
    blurb: "The Fed raised rates quickly and stocks fell for most of the year.",
  },
  {
    id: "ukraine-2022",
    name: "2022 Russia–Ukraine oil spike",
    start: "2022-02-01",
    end: "2022-03-08",
    blurb: "Oil jumped in the weeks after the invasion.",
  },
  {
    id: "svb-2023",
    name: "2023 bank week",
    start: "2023-03-08",
    end: "2023-03-13",
    blurb: "The week Silicon Valley Bank failed.",
  },
  {
    id: "yen-2024",
    name: "August 2024 yen unwind",
    start: "2024-07-31",
    end: "2024-08-05",
    blurb: "A sharp drop as the yen carry trade unwound.",
  },
  {
    id: "tariff-2025",
    name: "April 2025 tariff shock",
    start: "2025-04-02",
    end: "2025-04-08",
    blurb: "The first week after the April 2025 tariff announcement.",
  },
];
