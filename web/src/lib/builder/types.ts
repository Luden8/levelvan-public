// Формат страницы конструктора: дерево узлов. Его пишет редактор и AI, читает один рисовальщик.
// Своего кода у страницы нет: только числа, цвета, тексты и картинки (проверяет validate.ts).
// Единственное исключение, interactive, исполняется в изолированной рамке.

/** Размеры в пикселях макета: 1200 на компьютере, 640 на планшете, 320 на телефоне. */
export type Style = {
  /** Как лежат дети. */
  layout?: "column" | "row" | "grid";
  /** Число равных колонок сетки или их доли: [2, 1] — левая вдвое шире. */
  columns?: number | number[];
  gap?: number;
  /** Высоты рядов полотна (0 — по содержимому). Блок с рядами — это полотно. */
  rows?: number[];
  /** Место элемента на полотне: с какой колонки и ряда (с 1) и сколько занимает. */
  col?: number;
  row?: number;
  colSpan?: number;
  rowSpan?: number;
  alignSelf?: "start" | "center" | "end" | "stretch";
  justifySelf?: "start" | "center" | "end" | "stretch";
  align?: "start" | "center" | "end" | "stretch";
  justify?: "start" | "center" | "end" | "between" | "stretch";
  wrap?: boolean;

  width?: number;
  maxWidth?: number;
  /** Фон блока во всю ширину, а содержимое не шире этого и по центру. */
  contentWidth?: number;
  minHeight?: number;
  height?: number;
  padding?: number | number[];

  background?: string;
  /** Плавный переход цветов поверх background. */
  gradient?: { angle?: number; colors: string[] };
  /** Картинка во весь узел. */
  backgroundImage?: string;
  /** Ширина плитки, px: картинка повторяется узором. 0 или нет — одна на весь узел. */
  tile?: number;
  opacity?: number;
  letterSpacing?: number;
  color?: string;
  accent?: string;
  border?: string;
  radius?: number;
  /** Срезанные наискось углы: длина среза, px. Рамка и тень идут по срезу. */
  cut?: number;
  /** true — прежняя мягкая. У текста ложится под буквы, у картинки по контуру, у блока вокруг. */
  shadow?: boolean | Shadow;
  /** Размытие того, что под узлом («матовое стекло»), px. Нужен полупрозрачный фон. */
  glass?: number;
  /** Шрифт из набора (fonts.ts) или адрес загруженного файла. Наследуется вложенными. */
  font?: string;
  fontSize?: number;
  fontWeight?: 100 | 200 | 300 | 400 | 500 | 600 | 700 | 800 | 900;
  lineHeight?: number;
  textAlign?: "left" | "center" | "right";
  uppercase?: boolean;

  /**
   * Свободное положение: есть x — узел вынут из потока. x — левый край от середины
   * родителя, y — верх от верха родителя, w — ширина.
   */
  x?: number;
  y?: number;
  w?: number;
  rotate?: number;
  z?: number;
  hidden?: boolean;
  /** Стоит у верха экрана, пока страница листается дальше. */
  sticky?: boolean;
  /** Анимация: что и когда элемент делает (см. timeline.ts). */
  actions?: Action[];
  /** Какой формой открывается при crop. */
  mask?: Mask;
};

export type Shadow = { x?: number; y?: number; blur?: number; spread?: number; color: string };

export type Ease = "out" | "smooth" | "back" | "elastic" | "bounce" | "linear";
export type Mask = "left" | "bottom" | "window" | "circle";
/** Что запускает действие: дорожка секции, щелчок или мышь. */
export type Trigger = "main" | "click" | "hover";

/**
 * Вид элемента отличиями от обычного: x, y — сдвиг в процентах экрана (ширины и высоты),
 * crop — сколько процентов скрыто маской.
 */
export type Pose = {
  x?: number;
  y?: number;
  scale?: number;
  rotate?: number;
  opacity?: number;
  blur?: number;
  crop?: number;
  color?: string;
  background?: string;
};

export type Action = {
  /** Не задано — по дорожке секции. */
  on?: "click" | "hover";
  /** id того, по чему щёлкают или на что наводят; не задано — сам элемент. */
  source?: string;
  /** Начало и длительность: секунды, а у прокрутки — доли дорожки в тех же числах. */
  at: number;
  long: number;
  from?: Pose;
  to?: Pose;
  ease?: Ease;
  /** Идёт без конца: туда-обратно или каждый раз сначала. При прокрутке не действует. */
  repeat?: "yoyo" | "restart";
};

/** Дорожка секции: что её ведёт, сколько длится и замирает ли секция на это время во весь экран. */
export type Timeline = { run: "view" | "scroll"; length: number; pin?: boolean };

/** Движение элемента, одно на все ширины. loop и scroll вместе не бывают. */
export type Motion = {
  /** Как появляется, когда до него долистали. */
  enter?: "fade" | "up" | "down" | "left" | "right" | "zoom" | "blur" | "wipe";
  /** Вложенные (или карточки списка) появляются по очереди. */
  stagger?: boolean;
  /** Что делает всё время. */
  loop?: "float" | "pulse" | "sway" | "spin";
  /** Что делает по мере прокрутки. */
  scroll?: "slow" | "fast" | "grow" | "turn" | "slide" | "reveal";
  hover?: "lift" | "grow" | "glow" | "bright";
  /** Для прокрутки это сила эффекта. */
  speed?: "slow" | "fast";
  /** Секунды. В серии отсчитываются от её старта. */
  delay?: number;
  /** Сколько длится появление, секунды. */
  duration?: number;
  /** Текст выходит по словам или по буквам. */
  by?: "words" | "letters";
};

/** Правки для узких экранов накладываются на более широкие. */
type Base = { id?: string; style?: Style; tablet?: Style; phone?: Style; motion?: Motion; anchor?: string };

export type Widget = "buy" | "stats" | "program" | "lecturerReviews" | "enroll" | "bundle" | "faq" | "allReviews" | "bloggers";

/** Список из данных курса; внутри шаблона доступны {item.…} и {index}. */
export type Source = "lessons" | "tariffs" | "faq" | "reviews";

export type Node = Base &
  (
    /** timeline — только у секции: всё внутри движется по точкам (см. timeline.ts). */
    | { type: "box"; children?: Node[]; timeline?: Timeline }
    /** В тексте *выделение* и подстановки {course.title}, {lecturer.name}, {item.title}. */
    | { type: "text"; text: string; tag?: "h1" | "h2" | "h3" | "p" }
    | { type: "image"; src: string; alt?: string }
    | { type: "link"; text: string; href: string }
    | { type: "repeat"; source: Source; limit?: number; item: Node }
    | { type: "widget"; name: Widget; dark?: boolean }
    /** Нарисованная картинка. Показывается как <img>, поэтому код внутри не выполняется. */
    | { type: "drawing"; svg: string; alt?: string }
    /** Живая вставка со скриптом: только в изолированной рамке, без доступа к сайту и сети. */
    | { type: "interactive"; html: string; title?: string }
  );

export type PageDoc = { sections: Node[] };
