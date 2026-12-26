import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { db } from "@/lib/db";

const ANSWER = { ACCEPTED: "Coming", MAYBE: "Maybe", DECLINED: "Not coming" } as const;

/** What guests answered on the invitation, for the couple's private page. */
export async function GuestReplies({ invitationId }: { invitationId: string }) {
  const replies = await db.rsvp.findMany({ where: { invitationId }, orderBy: { createdAt: "desc" }, take: 1000 });
  const coming = replies.filter((reply) => reply.status === "ACCEPTED");
  const people = coming.reduce((total, reply) => total + reply.guestCount, 0);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Guest replies</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3">
        <p className="text-sm">
          {replies.length
            ? `${people} ${people === 1 ? "person is" : "people are"} coming.${replies.length > coming.length ? ` ${replies.length - coming.length} answered maybe or not coming.` : ""}`
            : "No replies yet. They appear here when guests answer on your website."}
        </p>
        {replies.length > 0 && (
          <ul className="divide-y text-sm">
            {replies.map((reply) => (
              <li key={reply.id} className="grid gap-0.5 py-3">
                <span className="flex justify-between gap-3">
                  <strong>{reply.guestName}</strong>
                  <span>
                    {ANSWER[reply.status]}
                    {reply.status === "ACCEPTED" && ` (${reply.guestCount})`}
                  </span>
                </span>
                {[reply.phone, reply.foodPreference, reply.comment].filter(Boolean).map((line, index) => (
                  <span key={index} className="text-muted-foreground [overflow-wrap:anywhere]">{line}</span>
                ))}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
