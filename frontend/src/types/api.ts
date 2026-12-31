export type PageKey = "resumo" | "meta" | "espiao" | "usuarios" | "configuracoes" | "servidor";

export interface User {
  id: number;
  name: string;
  email: string;
  whatsapp?: string | null;
  role: "super_admin" | "admin" | "user" | string;
  permissions: Record<string, boolean>;
  is_active: boolean;
  created_at?: string | null;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  total_pages: number;
}

export interface DashboardSummary {
  period: {
    preset: string;
    start_date: string;
    end_date: string;
  };
  kpis: {
    net_revenue_cents: number;
    gross_revenue_cents: number;
    ad_spend_cents: number;
    roas: number | null;
    profit_cents: number;
    pending_sales_cents: number;
    roi: number | null;
    product_costs_cents: number;
    refunded_sales_cents: number;
    margin_percent: number | null;
    additional_expenses_cents: number;
    sales_tax_cents: number;
    refund_rate_percent: number;
    platform_fees_cents: number;
    approved_orders_count: number;
    main_sales_count?: number;
    main_revenue_cents?: number;
    order_bump_count?: number;
    order_bump_revenue_cents?: number;
    order_bump_rate_percent?: number;
    pending_orders_count: number;
    refunded_orders_count: number;
  };
  sales_by_product: {
    product_id: number | null;
    product_name: string;
    orders_count: number;
    net_revenue_cents: number;
  }[];
  order_bumps_by_product?: {
    product_id: number | null;
    product_name: string;
    orders_count: number;
    net_revenue_cents: number;
    gross_revenue_cents: number;
  }[];
  daily_series?: {
    date: string;
    label: string;
    spend_cents: number;
    revenue_cents: number;
    profit_cents: number;
  }[];
  excluded_spend_cents?: number;
  include_non_sales?: boolean;
  origin_type?: TrafficOriginFilter;
  organic_summary?: OrganicSummary;
}

export type TrafficOriginFilter = "all" | "paid" | "organic";

export interface OrganicSummary {
  main_sales_count: number;
  order_bump_count: number;
  net_revenue_cents: number;
  gross_revenue_cents: number;
  share_of_total_percent: number;
}

export interface OrganicSourceRow {
  source_label: string;
  main_sales_count: number;
  order_bump_count: number;
  net_revenue_cents: number;
}

export interface OrganicOrderRow {
  id: number;
  external_transaction_id: string;
  product_name: string;
  buyer_name: string | null;
  is_order_bump: boolean;
  source_label: string;
  gross_amount_cents: number;
  net_amount_cents: number;
  ordered_at: string | null;
}

export interface OrganicOrdersResponse extends PaginatedResponse<OrganicOrderRow> {
  period: { preset: string; start_date: string; end_date: string };
  summary: {
    total_orders: number;
    main_sales_count: number;
    order_bump_count: number;
    net_revenue_cents: number;
    gross_revenue_cents: number;
  };
  by_source: OrganicSourceRow[];
}

export interface DashboardFiltersData {
  ad_accounts: { id: number; name: string; external_id: string }[];
  products: { id: number; name: string; platform: string }[];
  traffic_sources: string[];
  platforms: string[];
  meta_connected: boolean;
  meta_last_sync_at: string | null;
}

export type MetaLevel = "accounts" | "campaigns" | "adsets" | "ads";

export interface MetaRuleAlert {
  rule_id: number;
  rule_name: string;
  condition_type: "spend_no_sales" | "cpa_above" | "roas_above" | string;
  action_type: "notify_only" | "pause_and_notify" | string;
  date_window: string;
  reason: string;
}

export interface MetaRow {
  id: number;
  external_id: string;
  name: string;
  status: string;
  category?: "sales" | "leads" | "content" | null;
  objective?: string | null;
  is_hidden?: boolean;
  budget_cents: number;
  last_sync_at: string | null;
  sales_count: number;
  pending_sales_count?: number;
  pending_revenue_cents?: number;
  order_bump_count?: number;
  order_bump_revenue_cents?: number;
  cpa_cents: number | null;
  spend_cents: number;
  revenue_cents: number;
  profit_cents: number;
  roas: number | null;
  impressions: number;
  reach?: number;
  frequency?: number | null;
  clicks: number;
  link_clicks?: number;
  cpc_cents?: number | null;
  ctr_percent?: number | null;
  cpm_cents?: number | null;
  landing_page_views?: number;
  cost_per_view_cents?: number | null;
  initiate_checkout?: number;
  cost_per_ic_cents?: number | null;
  video_3s_views?: number;
  video_thruplay?: number;
  hook_rate_percent?: number | null;
  hold_rate_percent?: number | null;
  rule_alerts?: MetaRuleAlert[];
}

export interface MetaLevelResponse extends PaginatedResponse<MetaRow> {
  summary: {
    budget_cents: number;
    sales_count: number;
    pending_sales_count?: number;
    pending_revenue_cents?: number;
    order_bump_count?: number;
    order_bump_revenue_cents?: number;
    cpa_cents: number | null;
    spend_cents: number;
    revenue_cents: number;
    profit_cents: number;
    roas: number | null;
    impressions?: number;
    reach?: number;
    frequency?: number | null;
    clicks?: number;
    link_clicks?: number;
    cpc_cents?: number | null;
    ctr_percent?: number | null;
    cpm_cents?: number | null;
    landing_page_views?: number;
    cost_per_view_cents?: number | null;
    initiate_checkout?: number;
    cost_per_ic_cents?: number | null;
    video_3s_views?: number;
    video_thruplay?: number;
    hook_rate_percent?: number | null;
    hold_rate_percent?: number | null;
  };
}

export interface MetaAdPreview {
  ad_id: number;
  external_id: string;
  name: string;
  status: string;
  media_type: "video" | "image" | "unknown" | string;
  video_id: string | null;
  video_url: string | null;
  video_length_sec: number | null;
  image_url: string | null;
  preview_iframe_src: string | null;
  primary_text: string;
  headline: string;
  cta: string | null;
}

export interface IntegrationStatus {
  platform: string;
  is_connected: boolean;
  has_env_credentials: boolean;
  masked_token?: string | null;
  ad_account_ids?: string | null;
  last_sync_at: string | null;
  last_error: string | null;
  webhook_url: string | null;
  accounts_count: number;
}

export interface FinanceSettings {
  id: number;
  sales_tax_percent: number;
  default_gateway_fee_percent: number;
  default_product_cost_cents: number;
  coproducer_shares_traffic?: boolean;
  updated_at: string | null;
}

export interface ProductItem {
  id: number;
  platform: string;
  external_id: string;
  name: string;
  cost_cents: number;
}

export interface ExpenseItem {
  id: number;
  description: string;
  category: string;
  amount_cents: number;
  expense_date: string;
  notes: string | null;
  created_at: string | null;
}

export interface OrderItem {
  id: number;
  platform: string;
  external_transaction_id: string;
  product_id: number | null;
  product_name: string;
  buyer_name: string | null;
  buyer_email: string | null;
  status: string;
  gross_amount_cents: number;
  net_amount_cents: number;
  platform_fee_cents: number;
  currency: string;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  utm_content: string | null;
  utm_term: string | null;
  order_date: string;
  ordered_at: string | null;
}

export interface InfraAlertsConfig {
  pool_alert_enabled: boolean;
  pool_alert_percent: number;
  ram_alert_enabled: boolean;
  ram_alert_percent: number;
  cpu_alert_enabled: boolean;
  cpu_alert_percent: number;
  cooldown_minutes: number;
  webhook_url: string;
  notify_normalized: boolean;
  is_active: boolean;
}

export interface InfraSnapshot {
  collected_at: string;
  ram: {
    used_gb: number;
    total_gb: number;
    free_gb: number;
    percent: number;
    container_mb: number;
    status: string;
  };
  cpu: {
    percent: number;
    vcpus: number;
    alert_threshold_percent: number;
    status: string;
  };
  peaks_24h: {
    ram_percent: number;
    ram_gb: number;
    ram_at: string | null;
    cpu_percent: number;
    cpu_at: string | null;
  };
  database: {
    project_active: number;
    project_idle: number;
    project_total: number;
    pool_capacity: number;
    pool_base: number;
    pool_base_per_worker: number;
    overflow_total: number;
    overflow_per_worker: number;
    workers: number;
    occupancy_percent: number;
    global_total: number;
    global_active: number;
    global_idle: number;
    max_connections: number;
    project_db_name: string;
    project_size_mb: number;
    cluster_size_mb: number;
    today_peak_connections: number;
    today_peak_occupancy_percent: number;
    today_peak_at: string | null;
    status: string;
  };
  hourly_history: {
    period_label: string;
    peak_connections: number;
    occupancy_percent: number;
    status: string;
  }[];
  alerts: InfraAlertsConfig;
}

export interface ContainerLogLine {
  line_number: number;
  timestamp: string | null;
  level: "info" | "warn" | "error" | "http" | string;
  message: string;
}

export interface ContainerLogsResponse {
  service: string;
  container: string;
  command: string;
  counts: {
    all: number;
    info: number;
    warn: number;
    error: number;
    http: number;
  };
  total_lines: number;
  lines: ContainerLogLine[];
  error: string | null;
}

export interface BackupRecord {
  id: number;
  filename: string;
  storage_backend: "b2" | "local" | string;
  size_bytes: number;
  backup_type: "automatico" | "manual" | "importado" | string;
  created_at: string;
}

export interface BackupOverview {
  last_backup_at: string | null;
  last_backup_filename: string | null;
  next_backup_at: string | null;
  interval_hours: number;
  total_backups: number;
  max_retention: number;
  total_size_mb: number;
  b2_connected: boolean;
  storage_label: string;
  settings: {
    enabled: boolean;
    interval_hours: number;
    s3_prefix: string;
    max_retention: number;
  };
}

export interface UiAuditSectionResult {
  section_id: string;
  label: string;
  buttons_tested: number;
  duration_ms: number;
  status: "ok" | "error";
  errors: string[];
}

export interface UiAuditReport {
  total_sections: number;
  ok_sections: number;
  total_buttons_tested: number;
  duration_ms: number;
  sections: UiAuditSectionResult[];
}

export interface SystemAuditIssue {
  severity: "error" | "warning" | string;
  category: string;
  section: string;
  message: string;
  recommendation: string;
}

export interface SystemAuditRecord {
  id: number;
  trigger_type: string;
  status: "ok" | "warning" | "critical" | string;
  triggered_by_user_id: number | null;
  duration_ms: number;
  error_count: number;
  warning_count: number;
  avg_db_query_ms: number;
  max_db_query_ms: number;
  total_sql_queries: number;
  issues_json: SystemAuditIssue[];
  perf_metrics_json: {
    modules?: {
      module: string;
      detail: string;
      db_time_ms: number;
      sql_queries: number;
      status: "fast" | "attention" | "slow" | string;
    }[];
    simulation?: {
      ran: boolean;
      ok: boolean;
      duration_ms: number;
    };
    checklist?: {
      key: string;
      label: string;
      status: "ok" | "warning" | "error" | string;
      detail: string;
    }[];
    integrations?: {
      name: string;
      status: "ok" | "warning" | "error" | string;
      detail: string;
    }[];
    ui_audit?: UiAuditReport | null;
  };
  created_at: string;
}
