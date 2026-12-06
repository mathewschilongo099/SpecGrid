export type Status = 'Available' | 'Coming soon' | 'Rumored' | 'Discontinued' | null;

/** One spec section, e.g. { size: "6.3 inches", resolution: "1260 x 2800" } */
export type Section = Record<string, string>;

export interface DeviceSummary {
  id: string;
  name: string;
  image: string | null;
  status: Status;
  announced: string | null;
  url: string;
}

export interface Brand {
  id: string;
  name: string;
  deviceCount: number | null;
  url: string;
}

export interface DateInfo {
  raw: string;
  iso: string | null;
}

export interface DeviceDetail {
  id: string;
  name: string;
  image: string | null;
  status: Status;
  releaseDate: {
    announced: DateInfo | null;
    released: DateInfo | null;
    expected: DateInfo | null;
  };
  network: Section | null;
  dimensions: Section | null;
  display: Section | null;
  platform: Section | null;
  memory: Section | null;
  cameras: { main?: Section; selfie?: Section } | null;
  audio: Section | null;
  connectivity: Section | null;
  features: Section | null;
  battery: Section | null;
  colors: string[];
  models: string[];
  extra: Record<string, Section> | null;
  source: { url: string | null };
}
