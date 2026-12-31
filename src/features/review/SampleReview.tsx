import ReviewScreen from "./ReviewScreen";
import { sampleSolve } from "./sampleSolve";

const { solve, earlier, track } = sampleSolve();
const keep = () => {};

/** The review screen with a ready-made solve in it, for looking around. */
export default function SampleReview({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <ReviewScreen
      open={open}
      onClose={onClose}
      solve={solve}
      solves={earlier}
      clip={null}
      reading={false}
      canMark={false}
      replay={track}
      description="Sample solve. Your own reviews show your video here."
      onChange={keep}
    />
  );
}
