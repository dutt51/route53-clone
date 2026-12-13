export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}

export interface Zone {
  id: string;
  name: string;
  comment: string;
  type: "Public" | "Private";
  record_count: number;
  created_at: string;
}

export interface DnsRecord {
  id: number;
  zone_id: string;
  name: string;
  type: string;
  ttl: number;
  values: string[];
  routing_policy: string;
}

export const RECORD_TYPES = ["A", "AAAA", "CNAME", "TXT", "MX", "NS", "PTR", "SRV", "CAA"];
