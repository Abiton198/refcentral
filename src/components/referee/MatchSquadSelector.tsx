
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/use-toast";
import CameraCapture from "./CameraCapture";
import {
    ApiError,
    MatchRoster,
    RosterPlayer,
    getMatchRoster,
    issueCard,
    manualCheck,
    verifyPlayer,
} from "../../lib/playerIdentityApi";

/*
 * RefCentral referee squad selection and match-day identity verification.
 *
 * Main responsibilities:
 *  - Load the appointed match roster through the backend.
 *  - Display only players belonging to the selected team.
 *  - Capture a live face photo and submit it to the backend for comparison.
 *  - Show the returned similarity score with red, yellow, or green guidance.
 *  - Let the referee review both photos, retake the selfie, or record a
 *    manual identity decision with a reason.
 *  - Add verified or manually confirmed players to the selected squad.
 *  - Prevent suspended players from being added.
 *  - Record discipline through the backend.
 *
 * IMPORTANT:
 *  - The backend must enforce authentication, appointment access and team
 *    permissions. Frontend visibility is not a security boundary.
 *  - Similarity percentages are not identity probabilities.
 *  - A green score is not proof of identity or liveness.
 *  - Score thresholds are provisional UI guidance and must be calibrated
 *    against the score returned by the actual face-matching service.
 *  - The backend should return score as a normalized percentage from 0 to 100.
 */

export interface SquadPlayer {
    id: string;
    firstName: string;
    middleName: string | null;
    lastName: string;
    position: string | null;
    jerseyNumber: number | null;
    teamId: string;
    teamName: string;
    verification: {
        result: string;
        score: number | null;
        method: string;
    };
}

type Checkin = NonNullable<RosterPlayer["checkin"]>;

type FaceResult = {
    result: string;
    score: number | null;
};

type ScoreBand = {
    label: string;
    guidance: string;
    textClass: string;
    backgroundClass: string;
    borderClass: string;
    barClass: string;
};

/*
 * Provisional display bands:
 *  - Red: score below 50%.
 *  - Yellow: score from 50% to below 80%.
 *  - Green: score of 80% or higher.
 *
 * These bands describe the returned score only. The backend's result
 * (verified, uncertain, mismatch, etc.) remains important and is displayed
 * separately.
 */
const getScoreBand = (score: number | null): ScoreBand => {
    if (score === null || !Number.isFinite(score)) {
        return {
            label: "Score unavailable",
            guidance: "Review the photos and follow the referee's identity-check procedure.",
            textClass: "text-gray-700",
            backgroundClass: "bg-gray-100",
            borderClass: "border-gray-300",
            barClass: "bg-gray-400",
        };
    }

    if (score < 50) {
        return {
            label: "Low similarity",
            guidance:
                "Red indicator: the returned score is low. Review both photos carefully, retake the photo if needed, and check the player's registration or ID.",
            textClass: "text-red-800",
            backgroundClass: "bg-red-50",
            borderClass: "border-red-300",
            barClass: "bg-red-600",
        };
    }

    if (score < 80) {
        return {
            label: "Review recommended",
            guidance:
                "Yellow indicator: the returned score is in the review range. Compare both photos and use additional checks before making a decision.",
            textClass: "text-amber-800",
            backgroundClass: "bg-amber-50",
            borderClass: "border-amber-300",
            barClass: "bg-yellow-400",
        };
    }

    return {
        label: "High similarity",
        guidance:
            "Green indicator: the returned score is high. Still check that the photos show the same person; this score does not prove identity or detect every spoofing attempt.",
        textClass: "text-emerald-800",
        backgroundClass: "bg-emerald-50",
        borderClass: "border-emerald-300",
        barClass: "bg-emerald-600",
    };
};

const clampPercentage = (score: number): number =>
    Math.max(0, Math.min(100, score));

const formatScore = (score: number | null): string =>
    score === null || !Number.isFinite(score)
        ? "Unavailable"
        : `${clampPercentage(score).toFixed(1)}%`;

const isVerified = (player: RosterPlayer) =>
    player.checkin?.result === "verified" ||
    player.checkin?.result === "manual";

const fullName = (player: RosterPlayer) =>
    [player.firstName, player.middleName, player.lastName]
        .filter(Boolean)
        .join(" ");

const toSquadPlayer = (
    player: RosterPlayer,
    teamName: string,
    checkin: Checkin
): SquadPlayer => ({
    id: player.id,
    firstName: player.firstName,
    middleName: player.middleName || null,
    lastName: player.lastName,
    position: player.position ?? null,
    jerseyNumber: player.jerseyNumber ?? null,
    teamId: player.teamId,
    teamName,
    verification: {
        result: checkin.result,
        score: checkin.score ?? null,
        method: checkin.method,
    },
});

const Avatar: React.FC<{ player: RosterPlayer; size?: string }> = ({
    player,
    size = "w-11 h-11",
}) =>
    player.photoUrl ? (
        <img
            src={player.photoUrl}
            alt={fullName(player)}
            className={`${size} rounded-full object-cover bg-gray-200`}
        />
    ) : (
        <div
            className={`${size} rounded-full bg-gray-200 text-gray-500 flex items-center justify-center font-black`}
            aria-label={`No registered photo for ${fullName(player)}`}
        >
            {player.firstName?.[0] || "?"}
        </div>
    );

/* ────────────────────────── score feedback ────────────────────────── */

const SimilarityFeedback: React.FC<{
    score: number | null;
}> = ({ score }) => {
    const band = getScoreBand(score);
    const safeScore =
        score === null || !Number.isFinite(score)
            ? null
            : clampPercentage(score);

    return (
        <div
            className={`rounded-2xl border p-4 space-y-3 ${band.backgroundClass} ${band.borderClass}`}
            aria-live="polite"
        >
            <div className="flex items-center justify-between gap-3">
                <div>
                    <p className={`text-xs font-black uppercase ${band.textClass}`}>
                        Similarity feedback
                    </p>
                    <p className={`text-sm font-bold ${band.textClass}`}>
                        {band.label}
                    </p>
                </div>

                <div className="text-right">
                    <p className={`text-2xl font-black tabular-nums ${band.textClass}`}>
                        {formatScore(score)}
                    </p>
                    <p className="text-[10px] text-gray-500">
                        Backend-reported score
                    </p>
                </div>
            </div>

            <div
                className="h-3 w-full rounded-full bg-white/80 border border-black/5 overflow-hidden"
                role="progressbar"
                aria-label="Returned face similarity score"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={safeScore === null ? undefined : safeScore}
            >
                {safeScore !== null && (
                    <div
                        className={`h-full rounded-full transition-all duration-500 ${band.barClass}`}
                        style={{ width: `${safeScore}%` }}
                    />
                )}
            </div>

            <div className="grid grid-cols-3 gap-2 text-center text-[10px] font-bold">
                <div className="flex items-center justify-center gap-1 text-red-700">
                    <span className="inline-block w-2.5 h-2.5 rounded-full bg-red-600" />
                    Red: below 50%
                </div>
                <div className="flex items-center justify-center gap-1 text-amber-800">
                    <span className="inline-block w-2.5 h-2.5 rounded-full bg-yellow-400 border border-yellow-600" />
                    Yellow: 50–79.9%
                </div>
                <div className="flex items-center justify-center gap-1 text-emerald-800">
                    <span className="inline-block w-2.5 h-2.5 rounded-full bg-emerald-600" />
                    Green: 80%+
                </div>
            </div>

            <p className={`text-xs leading-relaxed ${band.textClass}`}>
                {band.guidance}
            </p>

            <p className="text-[10px] leading-relaxed text-gray-600">
                A similarity score is not a probability of identity. The colour
                is guidance for the referee, not an automatic identity decision.
            </p>
        </div>
    );
};

/* ────────────────────────── verification sheet ────────────────────── */

interface SheetProps {
    matchId: string;
    player: RosterPlayer;
    onVerified: (checkin: Checkin) => void;
    onClose: () => void;
}

const PlayerVerifySheet: React.FC<SheetProps> = ({
    matchId,
    player,
    onVerified,
    onClose,
}) => {
    const [stage, setStage] = useState<"capture" | "checking" | "result">(
        "capture"
    );
    const [live, setLive] = useState<string | null>(null);
    const [result, setResult] = useState<FaceResult | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [manualOpen, setManualOpen] = useState(!player.hasPhoto);
    const [reason, setReason] = useState("");
    const [busy, setBusy] = useState(false);

    const verified = result?.result === "verified";
    const scoreBand = getScoreBand(result?.score ?? null);

    const retake = () => {
        setLive(null);
        setResult(null);
        setError(null);
        setStage("capture");
        setManualOpen(false);
    };

    const handleCapture = async (blob: Blob, url: string) => {
        setLive(url);
        setStage("checking");
        setError(null);
        setResult(null);

        try {
            /*
             * verifyPlayer sends the captured photo to the backend.
             * The backend must authenticate the referee, verify appointment
             * access, compare against the registered photo, and log the check.
             *
             * Expected frontend response:
             * {
             *   result: "verified" | "uncertain" | "mismatch",
             *   score: number | null
             * }
             *
             * The score must be a normalized percentage between 0 and 100.
             */
            const response = await verifyPlayer(matchId, player.id, blob);

            const returnedScore =
                typeof response.score === "number" &&
                Number.isFinite(response.score)
                    ? clampPercentage(response.score)
                    : null;

            const returnedResult =
                typeof response.result === "string"
                    ? response.result.toLowerCase()
                    : "uncertain";

            setResult({
                result: returnedResult,
                score: returnedScore,
            });
            setStage("result");

            if (returnedResult === "verified") {
                onVerified({
                    result: "verified",
                    score: returnedScore,
                    method: "face",
                } as Checkin);
            } else {
                // Keep manual review available for uncertain or failed matches.
                setManualOpen(true);
            }
        } catch (e) {
            setError(
                e instanceof ApiError
                    ? e.message
                    : "Verification failed. Please try again."
            );
            setLive(null);
            setStage("capture");
        }
    };

    const confirmManually = async () => {
        if (reason.trim().length < 3) {
            setError(
                "Give a short reason for confirming this player manually."
            );
            return;
        }

        setBusy(true);
        setError(null);

        try {
            await manualCheck(matchId, player.id, reason.trim());

            onVerified({
                result: "manual",
                score: null,
                method: "manual",
            } as Checkin);

            toast({
                title: "Manual check recorded",
                description: `${fullName(player)} was recorded for referee review.`,
            });

            onClose();
        } catch (e) {
            setError(
                e instanceof ApiError
                    ? e.message
                    : "Could not record the manual confirmation."
            );
        } finally {
            setBusy(false);
        }
    };

    const giveCard = async (type: "yellow" | "red") => {
        const entered = window.prompt(
            `${type === "red" ? "Red" : "Yellow"} card for ${fullName(player)}. Reason:`
        );

        if (entered === null) return;

        if (entered.trim().length < 3) {
            toast({
                variant: "destructive",
                title: "Add a short reason for the card",
            });
            return;
        }

        if (
            type === "red" &&
            !window.confirm(
                `Issue a RED card to ${fullName(player)}? Please verify the applicable competition suspension rules before proceeding.`
            )
        ) {
            return;
        }

        try {
            const response = await issueCard(
                matchId,
                player.id,
                type,
                entered.trim()
            );

            toast({
                title:
                    type === "red"
                        ? "Red card recorded"
                        : "Yellow card recorded",
                description:
                    type === "red" && response.suspension
                        ? `${fullName(player)} is suspended until ${response.suspension.endDate}.`
                        : fullName(player),
            });
        } catch (e) {
            toast({
                variant: "destructive",
                title: "Could not record the card",
                description:
                    e instanceof ApiError ? e.message : undefined,
            });
        }
    };

    const resultLabel = () => {
        if (!result) return "No comparison result";

        switch (result.result) {
            case "verified":
                return "Backend result: verified";
            case "uncertain":
                return "Backend result: uncertain";
            case "mismatch":
                return "Backend result: mismatch";
            default:
                return `Backend result: ${result.result}`;
        }
    };

    return (
        <div className="fixed inset-0 z-[260] bg-black/85 backdrop-blur-sm flex items-end sm:items-center justify-center">
            <div className="bg-white w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-t-[2rem] sm:rounded-[2rem] p-6 space-y-4">
                {/* Player identity */}
                <div className="flex items-center gap-3">
                    <Avatar player={player} size="w-14 h-14" />

                    <div className="flex-1 min-w-0">
                        <p className="font-black text-gray-900 truncate">
                            {fullName(player)}
                        </p>
                        <p className="text-xs text-gray-500">
                            {player.jerseyNumber
                                ? `#${player.jerseyNumber} • `
                                : ""}
                            {player.position || "Position not set"}
                            {player.dateOfBirth
                                ? ` • DOB ${player.dateOfBirth}`
                                : ""}
                        </p>
                    </div>

                    <button
                        onClick={onClose}
                        className="text-gray-400 text-xl px-2"
                        aria-label="Close player verification"
                    >
                        ✕
                    </button>
                </div>

                {error && (
                    <p
                        role="alert"
                        className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl p-3"
                    >
                        {error}
                    </p>
                )}

                {/* Camera step */}
                {player.hasPhoto && stage === "capture" && (
                    <div className="space-y-2">
                        <p className="text-sm font-bold text-gray-800">
                            Capture the player
                        </p>
                        <p className="text-xs text-gray-500">
                            Ask the player to face the camera in good lighting.
                            Keep the face unobstructed and centred.
                        </p>

                        <CameraCapture
                            facing="user"
                            onCapture={handleCapture}
                            hint="Take a live face photo. RefCentral will compare it with the registered player photo."
                        />
                    </div>
                )}

                {!player.hasPhoto && (
                    <div className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3 space-y-1">
                        <p className="font-bold">
                            No registered photo
                        </p>
                        <p>
                            This player cannot be checked against a registered
                            photo. The team manager should complete the player's
                            registration. Use manual confirmation only after
                            checking the player's identity using the applicable
                            match-day procedure.
                        </p>
                    </div>
                )}

                {/* Waiting for backend */}
                {stage === "checking" && (
                    <div className="text-center py-6 space-y-3">
                        {live && (
                            <img
                                src={live}
                                alt="Captured player selfie"
                                className="w-40 mx-auto rounded-2xl"
                            />
                        )}

                        <div className="flex justify-center">
                            <span className="w-7 h-7 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
                        </div>

                        <p className="text-sm font-bold text-gray-700">
                            Comparing photos…
                        </p>
                        <p className="text-xs text-gray-500">
                            Waiting for the RefCentral backend to return the
                            comparison result.
                        </p>
                    </div>
                )}

                {/* Comparison result and referee review */}
                {stage === "result" && result && (
                    <div className="space-y-4">
                        <div className="rounded-xl bg-gray-50 border p-3">
                            <p className="text-xs font-black uppercase text-gray-500">
                                Identity check
                            </p>
                            <p
                                className={`text-sm font-black mt-1 ${
                                    verified
                                        ? "text-emerald-700"
                                        : result.result === "uncertain"
                                          ? "text-amber-700"
                                          : "text-red-700"
                                }`}
                            >
                                {resultLabel()}
                            </p>
                        </div>

                        {/* Side-by-side visual review */}
                        <div className="grid grid-cols-2 gap-3">
                            <div className="min-w-0">
                                <p className="text-[10px] font-black text-gray-500 uppercase mb-2">
                                    Registered photo
                                </p>

                                {player.photoUrl ? (
                                    <img
                                        src={player.photoUrl}
                                        alt={`Registered photo of ${fullName(player)}`}
                                        className="w-full rounded-2xl object-cover aspect-[3/4] bg-gray-100"
                                    />
                                ) : (
                                    <div className="aspect-[3/4] rounded-2xl bg-gray-100 flex items-center justify-center text-xs text-gray-500 text-center p-2">
                                        No registered photo
                                    </div>
                                )}
                            </div>

                            <div className="min-w-0">
                                <p className="text-[10px] font-black text-gray-500 uppercase mb-2">
                                    Live selfie
                                </p>

                                {live ? (
                                    <img
                                        src={live}
                                        alt={`Live selfie of ${fullName(player)}`}
                                        className="w-full rounded-2xl object-cover aspect-[3/4] bg-gray-100"
                                    />
                                ) : (
                                    <div className="aspect-[3/4] rounded-2xl bg-gray-100 flex items-center justify-center text-xs text-gray-500">
                                        No live photo
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Percentage and red/yellow/green feedback */}
                        <SimilarityFeedback score={result.score} />

                        {/* Referee decision guidance */}
                        <div className="rounded-xl border border-blue-200 bg-blue-50 p-3 space-y-1">
                            <p className="text-xs font-black uppercase text-blue-900">
                                Referee review
                            </p>
                            <p className="text-xs leading-relaxed text-blue-900">
                                Compare the registered photo with the live selfie.
                                Consider image quality, changes in appearance and
                                any required identification documents. If you are
                                not satisfied, retake the photo or record a manual
                                check with a reason.
                            </p>
                        </div>

                        <div className="flex flex-col gap-2">
                            {verified ? (
                                <Button
                                    className="w-full bg-emerald-600 hover:bg-emerald-700 h-12 rounded-xl font-bold"
                                    onClick={onClose}
                                >
                                    Accept result and finish
                                </Button>
                            ) : (
                                <Button
                                    variant="outline"
                                    className="w-full h-12 rounded-xl font-bold"
                                    onClick={retake}
                                >
                                    Retake photo
                                </Button>
                            )}

                            {!manualOpen && (
                                <button
                                    type="button"
                                    onClick={() => setManualOpen(true)}
                                    className="w-full text-sm text-blue-700 underline py-2"
                                >
                                    Review manually / record referee decision
                                </button>
                            )}
                        </div>
                    </div>
                )}

                {/* Manual confirmation */}
                {manualOpen && (
                    <div className="space-y-3 border-t pt-4">
                        <div>
                            <p className="text-xs font-black text-gray-600 uppercase">
                                Manual identity review
                            </p>
                            <p className="text-xs text-gray-500 mt-1 leading-relaxed">
                                Use this option only after checking the player's
                                identity yourself. Your reason will be sent to the
                                backend for recording in the match-day audit trail.
                            </p>
                        </div>

                        <textarea
                            value={reason}
                            onChange={(event) => setReason(event.target.value)}
                            rows={3}
                            maxLength={500}
                            placeholder="Reason, e.g. checked the player's ID and confirmed their registration details"
                            className="w-full border rounded-xl p-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                            aria-label="Reason for manual identity confirmation"
                        />

                        <p className="text-right text-[10px] text-gray-400">
                            {reason.length}/500 characters
                        </p>

                        <Button
                            className="w-full bg-slate-900 hover:bg-slate-800 h-12 rounded-xl font-bold"
                            onClick={confirmManually}
                            disabled={busy || reason.trim().length < 3}
                        >
                            {busy
                                ? "Recording manual check…"
                                : "Confirm player manually"}
                        </Button>

                        {player.hasPhoto && (
                            <button
                                type="button"
                                onClick={() => {
                                    setManualOpen(false);
                                    setError(null);
                                }}
                                className="w-full text-xs text-gray-500 underline py-1"
                            >
                                Cancel manual review
                            </button>
                        )}
                    </div>
                )}

                {/* Discipline */}
                <div className="border-t pt-4">
                    <p className="text-xs font-black text-gray-500 uppercase mb-2">
                        Discipline
                    </p>

                    <div className="flex gap-2">
                        <button
                            type="button"
                            onClick={() => giveCard("yellow")}
                            className="flex-1 py-3 rounded-xl bg-yellow-400 hover:bg-yellow-300 text-yellow-950 text-sm font-black"
                        >
                            Yellow card
                        </button>

                        <button
                            type="button"
                            onClick={() => giveCard("red")}
                            className="flex-1 py-3 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-black"
                        >
                            Red card
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};

/* ────────────────────────── squad selector ─────────────────────────── */

interface Props {
    matchId: string;
    side: "home" | "away";
    selected: SquadPlayer[];
    onToggle: (player: SquadPlayer) => void;
    onClose: () => void;
}

export const MatchSquadSelector: React.FC<Props> = ({
    matchId,
    side,
    selected,
    onToggle,
    onClose,
}) => {
    const [roster, setRoster] = useState<MatchRoster | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [active, setActive] = useState<RosterPlayer | null>(null);

    const load = useCallback(async () => {
        setLoading(true);
        setError(null);

        try {
            const response = await getMatchRoster(matchId);
            setRoster(response);
        } catch (e) {
            setError(
                e instanceof ApiError
                    ? e.message
                    : "Could not load the players."
            );
        } finally {
            setLoading(false);
        }
    }, [matchId]);

    useEffect(() => {
        void load();
    }, [load]);

    const teamId =
        side === "home" ? roster?.homeTeamId : roster?.awayTeamId;

    const teamName =
        (side === "home" ? roster?.homeTeam : roster?.awayTeam) || "Team";

    const players = useMemo(
        () =>
            (roster?.players ?? [])
                .filter((player) => player.teamId === teamId)
                .sort(
                    (a, b) =>
                        (a.jerseyNumber ?? 999) -
                            (b.jerseyNumber ?? 999) ||
                        a.lastName.localeCompare(b.lastName)
                ),
        [roster, teamId]
    );

    const isSelected = (id: string) =>
        selected.some((player) => player.id === id);

    const verifiedCount = players.filter(isVerified).length;

    const handleVerified = (
        player: RosterPlayer,
        checkin: Checkin
    ) => {
        setRoster((previous) =>
            previous
                ? {
                      ...previous,
                      players: previous.players.map((item) =>
                          item.id === player.id
                              ? { ...item, checkin }
                              : item
                      ),
                  }
                : previous
        );

        // Add the player to the squad only after verification or manual review.
        if (!isSelected(player.id)) {
            onToggle(toSquadPlayer(player, teamName, checkin));
        }
    };

    const checkinBadge = (player: RosterPlayer) => {
        const checkin = player.checkin;

        if (!checkin) {
            return <span className="text-gray-400">Not verified</span>;
        }

        if (checkin.result === "verified") {
            const band = getScoreBand(checkin.score ?? null);

            return (
                <span className={band.textClass}>
                    ✓ Face check {formatScore(checkin.score ?? null)}
                </span>
            );
        }

        if (checkin.result === "manual") {
            return (
                <span className="text-blue-600">
                    ✓ Confirmed manually
                </span>
            );
        }

        if (checkin.result === "uncertain") {
            return (
                <span className="text-amber-700">
                    Review required{" "}
                    {formatScore(checkin.score ?? null)}
                </span>
            );
        }

        return (
            <span className="text-red-600">
                Mismatch {formatScore(checkin.score ?? null)}
            </span>
        );
    };

    return (
        <div className="fixed inset-0 z-[150] bg-black/80 backdrop-blur-md flex items-end justify-center">
            <div className="bg-white w-full max-w-lg h-[85vh] rounded-t-[2.5rem] flex flex-col overflow-hidden animate-in slide-in-from-bottom duration-300">
                {/* Header */}
                <div className="p-6 bg-gray-900 text-white flex justify-between items-center">
                    <div className="min-w-0">
                        <h3 className="font-black uppercase truncate">
                            {teamName}
                        </h3>
                        <p className="text-[10px] text-gray-400">
                            {selected.length} in squad • {verifiedCount}/
                            {players.length} checked
                        </p>
                    </div>

                    <Button
                        variant="ghost"
                        className="text-white"
                        onClick={onClose}
                    >
                        ✕
                    </Button>
                </div>

                <div className="px-6 pt-4 space-y-2">
                    <p className="text-xs text-gray-500">
                        Verify each player before adding them to the squad.
                        The returned similarity score includes colour-coded
                        feedback to support your review.
                    </p>

                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-[10px] font-bold">
                        <span className="text-red-700">● Red: below 50%</span>
                        <span className="text-amber-700">
                            ● Yellow: 50–79.9%
                        </span>
                        <span className="text-emerald-700">
                            ● Green: 80%+
                        </span>
                    </div>
                </div>

                {/* Roster */}
                <div className="flex-1 overflow-y-auto p-6 pt-3 space-y-2">
                    {loading && (
                        <p className="text-sm text-gray-500 text-center py-8">
                            Loading players…
                        </p>
                    )}

                    {error && (
                        <div className="text-center py-8 space-y-3">
                            <p className="text-sm text-red-700">{error}</p>
                            <Button
                                variant="outline"
                                onClick={() => void load()}
                            >
                                Try again
                            </Button>
                        </div>
                    )}

                    {!loading && !error && !teamId && (
                        <div className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">
                            The backend roster did not return a team ID for
                            this side of the fixture. Check the appointment's
                            homeTeamId and awayTeam fields.
                        </div>
                    )}

                    {!loading && !error && teamId && players.length === 0 && (
                        <p className="text-sm text-gray-500 text-center py-8">
                            No registered players were returned for this team.
                            The team manager must register players before they
                            can be checked.
                        </p>
                    )}

                    {players.map((player) => {
                        const suspended = player.suspension.active;
                        const verified = isVerified(player);
                        const selectedNow = isSelected(player.id);

                        return (
                            <div
                                key={player.id}
                                className={`p-3 rounded-2xl border-2 flex items-center gap-3 ${
                                    suspended
                                        ? "bg-red-50 border-red-300"
                                        : selectedNow
                                          ? "bg-emerald-50 border-emerald-500"
                                          : "bg-gray-50 border-transparent"
                                }`}
                            >
                                <Avatar player={player} />

                                <div className="flex-1 min-w-0">
                                    <p className="font-bold text-sm text-gray-900 truncate">
                                        {player.jerseyNumber
                                            ? `#${player.jerseyNumber} `
                                            : ""}
                                        {fullName(player)}
                                    </p>

                                    <p className="text-[11px] text-gray-500 truncate">
                                        {player.position || "Position not set"}
                                    </p>

                                    {suspended ? (
                                        <p className="text-[11px] font-black text-red-700">
                                            SUSPENDED until{" "}
                                            {player.suspension.endDate} —
                                            cannot play
                                        </p>
                                    ) : (
                                        <p className="text-[11px] font-bold">
                                            {checkinBadge(player)}
                                            {!player.hasPhoto && (
                                                <span className="text-amber-600">
                                                    {" "}
                                                    • no registered photo
                                                </span>
                                            )}
                                        </p>
                                    )}
                                </div>

                                {!suspended && (
                                    <div className="flex flex-col items-end gap-2">
                                        {verified ? (
                                            <>
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        onToggle(
                                                            toSquadPlayer(
                                                                player,
                                                                teamName,
                                                                player.checkin as Checkin
                                                            )
                                                        )
                                                    }
                                                    className={`px-3 py-1.5 rounded-full text-xs font-black ${
                                                        selectedNow
                                                            ? "bg-emerald-600 text-white"
                                                            : "bg-white border border-gray-300 text-gray-700"
                                                    }`}
                                                >
                                                    {selectedNow
                                                        ? "Remove"
                                                        : "In squad? Add"}
                                                </button>

                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        setActive(player)
                                                    }
                                                    className="text-[10px] text-gray-500 underline"
                                                >
                                                    Review
                                                </button>
                                            </>
                                        ) : (
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setActive(player)
                                                }
                                                className="px-3 py-1.5 rounded-full text-xs font-black bg-blue-600 hover:bg-blue-700 text-white"
                                            >
                                                {player.hasPhoto
                                                    ? "Verify"
                                                    : "Confirm"}
                                            </button>
                                        )}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>

                {/* Footer */}
                <div className="p-6 flex gap-3 border-t">
                    <Button
                        variant="outline"
                        className="rounded-xl font-bold"
                        onClick={() => void load()}
                        disabled={loading}
                    >
                        Refresh
                    </Button>

                    <Button
                        className="flex-1 bg-emerald-600 hover:bg-emerald-700 h-12 rounded-xl font-bold"
                        onClick={onClose}
                    >
                        Confirm Selection
                    </Button>
                </div>
            </div>

            {active && (
                <PlayerVerifySheet
                    matchId={matchId}
                    player={active}
                    onVerified={(checkin) =>
                        handleVerified(active, checkin)
                    }
                    onClose={() => setActive(null)}
                />
            )}
        </div>
    );
};

export default MatchSquadSelector;
