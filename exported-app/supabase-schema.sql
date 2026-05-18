create table if not exists color_stock (
  id text primary key,
  code text not null,
  base text not null,
  fitters jsonb not null default '[]'::jsonb,
  location text not null,
  quantity integer not null default 1,
  batch text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists color_stock_code_idx on color_stock (code);
create index if not exists color_stock_location_idx on color_stock (location);
create index if not exists color_stock_updated_at_idx on color_stock (updated_at desc);
