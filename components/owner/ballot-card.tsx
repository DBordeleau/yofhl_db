import Link from 'next/link';
import Arrow from '@/components/arrow';
import { easternTime } from '@/lib/award-vote/eastern-time';

export interface BallotCardBallot {
    teamName: string;
    /** ISO timestamp */
    ballotLock: string;
    submitted: boolean;
}

/** The owner's ballot on the owner page, while it can still be changed */
export default function BallotCard({ ballot }: { ballot: BallotCardBallot }) {
    const lock = `${easternTime(ballot.ballotLock)} ET`;
    return <Link href="/owner/ballot" className="my-6 flex items-center justify-between gap-4 rounded-2xl bg-ink p-5 text-white hover:bg-[#232C4A] focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-rink-line">
        <div>
            <h2 className="text-lg font-extrabold">{ballot.teamName} ballot</h2>
            <p className="mt-1 text-sm text-slate-300">{ballot.submitted ? `Submitted. You can change it until ${lock}.` : `Submit your ballot by ${lock}.`}</p>
        </div>
        <Arrow className="text-xl" />
    </Link>;
}
