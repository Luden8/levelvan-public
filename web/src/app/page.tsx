import { readFileSync } from "node:fs";
import path from "node:path";
import { Belt } from "@/components/Belt";
import { BeltFilter } from "@/components/BeltFilter";
import { AboutBlock, SubscribeBlock } from "@/components/HomeBlocks";
import { getHome } from "@/lib/api";

// Баннер акции перенесён с действующего сайта целиком (tools/import) и лежит в репозитории.
const banner = readFileSync(path.join(process.cwd(), "src/content/home-banner.html"), "utf8");

export default async function HomePage() {
  const { belts } = await getHome();
  const featured = belts.filter((belt) => !belt.category);
  const byTopic = belts.filter((belt) => belt.category);
  return (
    <>
      <h1 className="sr-only">Онлайн-курсы о культуре и науке</h1>
      <div dangerouslySetInnerHTML={{ __html: banner }} />
      <div id="belts">
        {featured.map((belt) => (
          <div key={belt.title} className="after-banner">
            <Belt belt={belt} />
          </div>
        ))}
      </div>
      {byTopic.length > 0 && (
        <BeltFilter categories={byTopic.map((belt) => belt.category!)}>
          {byTopic.map((belt) => (
            <Belt key={belt.title} belt={belt} row />
          ))}
        </BeltFilter>
      )}
      <AboutBlock />
      <SubscribeBlock />
    </>
  );
}
