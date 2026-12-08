import { Card } from "@/components/ui/card";

export interface ApprovedTestimonial {
  id: string;
  authorName: string;
  businessName: string;
  quote: string;
}

export interface ApprovedPartnerLogo {
  id: string;
  name: string;
  logoUrl: string;
}

export interface ApprovedCaseStudy {
  id: string;
  title: string;
  summary: string;
}

/**
 * Reusable social proof components kept hidden until genuine, founder-approved
 * merchant testimonials, logos, or case studies are provided.
 */
export function ApprovedTestimonialsSection({
  items = [],
}: {
  items?: ApprovedTestimonial[];
}) {
  if (items.length === 0) return null;
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
      {items.map((item) => (
        <Card key={item.id} className="p-5 space-y-2">
          <p className="text-sm text-slate-700 leading-relaxed">{item.quote}</p>
          <p className="text-xs font-bold text-slate-900">
            {item.authorName} — {item.businessName}
          </p>
        </Card>
      ))}
    </div>
  );
}

export function ApprovedMerchantLogosBar({
  logos = [],
}: {
  logos?: ApprovedPartnerLogo[];
}) {
  if (logos.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center justify-center gap-6 py-4">
      {logos.map((logo) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={logo.id} src={logo.logoUrl} alt={logo.name} className="h-8 object-contain" />
      ))}
    </div>
  );
}

export function ApprovedCaseStudiesSection({
  studies = [],
}: {
  studies?: ApprovedCaseStudy[];
}) {
  if (studies.length === 0) return null;
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      {studies.map((s) => (
        <Card key={s.id} className="p-5 space-y-2">
          <h4 className="text-base font-bold text-slate-900">{s.title}</h4>
          <p className="text-xs text-slate-600">{s.summary}</p>
        </Card>
      ))}
    </div>
  );
}
