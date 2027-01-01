import news2412 from "./202412.json" with { type: "json" };
import news2501 from "./202501.json" with { type: "json" };
import news2502 from "./202502.json" with { type: "json" };
import news2503 from "./202503.json" with { type: "json" };
import news2504 from "./202504.json" with { type: "json" };
import news2505 from "./202505.json" with { type: "json" };
import news2506 from "./202506.json" with { type: "json" };
import news2507 from "./202507.json" with { type: "json" };
import news2508 from "./202508.json" with { type: "json" };
import news2509 from "./202509.json" with { type: "json" };
import news2510 from "./202510.json" with { type: "json" };
import news2511 from "./202511.json" with { type: "json" };
import news2512 from "./202512.json" with { type: "json" };
import news2601 from "./202601.json" with { type: "json" };
import news2602 from "./202602.json" with { type: "json" };
import news2603 from "./202603.json" with { type: "json" };
import news2604 from "./202604.json" with { type: "json" };
import news2605 from "./202605.json" with { type: "json" };
import news2606 from "./202606.json" with { type: "json" };
import news2608 from "./202608.json" with { type: "json" };
import news2609 from "./202609.json" with { type: "json" };
import news2610 from "./202610.json" with { type: "json" };
import news2611 from "./202611.json" with { type: "json" };
import news2612 from "./202612.json" with { type: "json" };
import news2701 from "./202701.json" with { type: "json" };

// Import avatars for each category
import paperImg from "../../assets/hinta/paper.png";
import newsImg from "../../assets/hinta/news.png";
import applicationImg from "../../assets/hinta/application.png";
import eventsImg from "../../assets/hinta/events.png";
import dslImg from "../../assets/hinta/dsl.png";
import bugImg from "../../assets/hinta/bug.png";
import gnarkImg from "../../assets/hinta/gnark.png";
import researchImg from "../../assets/hinta/research.png";

export type {
  BilingualText,
  BilingualNotes,
  Project,
  DailyNewsItem,
  ProcessedDailyNewsItem,
  QAItem,
} from "./types";
import { getWeekday, type DailyNewsItem, type ProcessedDailyNewsItem } from "./types";

// Category to avatar mapping (deterministic)
export const categoryAvatars: Record<string, any> = {
  论文: paperImg,
  新闻: newsImg,
  开源: applicationImg,
  视频: eventsImg,
  博客: dslImg,
  活动: eventsImg,
  工具: gnarkImg,
  应用: applicationImg,
  信息: newsImg,
  漏洞: bugImg,
};

// Default avatar for unknown categories
export const defaultAvatar = researchImg;

export const newsData: ProcessedDailyNewsItem[] = [
  ...news2412,
  ...news2501,
  ...news2502,
  ...news2503,
  ...news2504,
  ...news2505,
  ...news2506,
  ...news2507,
  ...news2508,
  ...news2509,
  ...news2510,
  ...news2511,
  ...news2512,
  ...news2601,
  ...news2602,
  ...news2603,
  ...news2604,
  ...news2605,
  ...news2606,
  ...news2608,
  ...news2609,
  ...news2610,
  ...news2611,
  ...news2612,
  ...news2701,
].map((item: DailyNewsItem): ProcessedDailyNewsItem => {
  const [year, month, day] = item.date.split("-");
  return {
    ...item,
    year,
    month,
    day,
    weekday: getWeekday(item.date),
    weekdayNumber: new Date(item.date).getDay(),
  };
});
