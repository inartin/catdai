import Link from 'next/link';
import { advancedFilters, currencies, propertyTypes, sortKeys, statuses, transactions } from '@/lib/auction-search';

const control = 'h-11 min-w-0 w-full rounded-lg border border-control-border bg-surface px-3 text-sm text-heading focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25';

function Select({ name, copy, values, options, labels, optional = true }) {
  return (
    <label className="grid min-w-0 gap-1.5 text-sm font-medium text-heading">
      {copy.fields[name]}
      <select name={name} defaultValue={values[name]} className={control}>
        {optional && <option value="">{name === 'currency' ? copy.any : copy.all}</option>}
        {options.map(value => <option key={value} value={value}>{labels?.[value] ?? value}</option>)}
      </select>
    </label>
  );
}

function Input({ name, copy, values, type = 'text', placeholder }) {
  return (
    <label className="grid min-w-0 gap-1.5 text-sm font-medium text-heading">
      {copy.fields[name]}
      <input name={name} defaultValue={values[name]} type={type} placeholder={placeholder} className={control}
        maxLength={type === 'text' ? (name === 'cadastral_number' ? 35 : 100) : undefined}
        min={type === 'number' ? 0 : undefined} step={type === 'number' ? 'any' : undefined}
        inputMode={type === 'number' || name === 'cadastral_number' ? 'decimal' : undefined} />
    </label>
  );
}

export default function AuctionFilters({ href, values, copy, locked }) {
  const shared = { values, copy };
  const defaultStatus = values.cadastral_number ? 'all' : 'open';
  const hasAdvanced = advancedFilters.some(field => field === 'status' ? values.status !== defaultStatus : values[field]);
  return (
    <form action={href} method="get" className="rounded-2xl border border-divider bg-surface p-4 shadow-sm sm:p-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[1.25fr_1fr_1fr_1fr]">
        <Input name="locality" placeholder="Chișinău" {...shared} />
        <Select name="property_type" options={propertyTypes} labels={copy.properties} {...shared} />
        <Select name="transaction_type" options={transactions} labels={copy.transactions} {...shared} />
        {locked ? <Select name="status" options={statuses} labels={copy.statuses} optional={false} {...shared} />
          : <Select name="sort" options={sortKeys} labels={copy.sorts} optional={false} {...shared} />}
      </div>
      {!locked && <details open={hasAdvanced || undefined} className="group mt-3 border-b border-divider">
        <summary className="flex min-h-11 cursor-pointer select-none items-center gap-2 text-sm font-semibold text-heading [&::-webkit-details-marker]:hidden">
          <span className="grid w-3 place-items-center" aria-hidden="true">
            <span className="group-open:hidden">+</span><span className="hidden group-open:inline">−</span>
          </span>
          {copy.moreFilters}
        </summary>
        <div className="grid gap-4 pb-5 pt-2 sm:grid-cols-2 lg:grid-cols-4">
          <Input name="cadastral_number" placeholder="0100313.141.01.074" {...shared} />
          <Input name="district" {...shared} />
          <Select name="status" options={statuses} labels={copy.statuses} optional={false} {...shared} />
          <Select name="currency" options={currencies} {...shared} />
          <Input name="min_price" type="number" {...shared} />
          <Input name="max_price" type="number" {...shared} />
          <Input name="min_area" type="number" {...shared} />
          <Input name="max_area" type="number" {...shared} />
          <Input name="auction_from" type="date" {...shared} />
          <Input name="auction_to" type="date" {...shared} />
        </div>
      </details>}
      <div className="mt-4 flex flex-wrap items-center justify-end gap-3">
        <Link href={href} prefetch={false} className="inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-medium text-secondary hover:bg-surface-muted">
          {copy.clear}
        </Link>
        <button type="submit" className="min-h-11 cursor-pointer rounded-lg bg-primary px-5 text-sm font-semibold text-white hover:bg-primary-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
          {copy.apply}
        </button>
      </div>
    </form>
  );
}
