import type { Metadata } from "next";
import { AboutBlock, SubscribeBlock } from "@/components/HomeBlocks";

export const metadata: Metadata = { title: "Экскурсии по Москве и однодневные путешествия за ее пределы" };

/** На действующем сайте туров сейчас нет: только заголовок и общие блоки. */
export default function TravelsPage() {
  return (
    <>
      <h1 className="container section" style={{ textAlign: "center", fontSize: "clamp(28px, 4vw, 48px)", paddingBottom: 0 }}>
        Выбираемся из Москвы на прогулки: к иконам Переславль-Залесского, в усадьбу Абрамцево, в Сергиев Посад и Коломну
      </h1>
      <AboutBlock />
      <SubscribeBlock />
    </>
  );
}
