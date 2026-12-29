"""Renders training images of a stickerless 3x3 being held in front of a webcam.

Keypoints are named by where they sit in the image: the top face's far-left,
far-right, near-right and near-left corners, then the front face's lower-right
and lower-left corners. Yaw stays within 40 degrees so "front" is never in doubt.
"""
import cv2
import numpy as np

WIDTH, HEIGHT = 384, 216
SUPER = 2  # draw large, then shrink, for soft edges
COVERED = 6
COLORS = ("white", "yellow", "green", "blue", "red", "orange")
# BGR, as these plastics look under indoor light.
BASE = np.array(
    [(225, 228, 228), (40, 225, 235), (60, 205, 60), (210, 110, 18), (25, 45, 225), (30, 135, 250)],
    np.float32,
)

# Each face: outward normal, then the image-right and image-down directions when seen head on.
FACES = {
    "top": ((0, 1, 0), (1, 0, 0), (0, 0, 1)),
    "front": ((0, 0, 1), (1, 0, 0), (0, -1, 0)),
    "right": ((1, 0, 0), (0, 0, -1), (0, -1, 0)),
    "left": ((-1, 0, 0), (0, 0, 1), (0, -1, 0)),
    "bottom": ((0, -1, 0), (1, 0, 0), (0, 0, -1)),
    "back": ((0, 0, -1), (-1, 0, 0), (0, -1, 0)),
}
FACES = {k: tuple(np.array(v, np.float32) for v in f) for k, f in FACES.items()}


def rounded_square(half, radius, steps=4):
    """Outline of a rounded square centred on the origin."""
    inner = half - radius
    points = []
    for quarter, (cx, cy) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))):
        for angle in np.linspace(quarter, quarter + 1, steps) * np.pi / 2:
            points.append((cx * inner + radius * np.cos(angle), cy * inner + radius * np.sin(angle)))
    return np.array(points, np.float32)


def rotation(axis, angle):
    return cv2.Rodrigues(np.asarray(axis, np.float32) * angle)[0].astype(np.float32)


def background(rng, w, h):
    corners = rng.uniform(20, 235, (2, 2, 3)).astype(np.float32)
    if rng.random() < 0.5:  # most rooms are dull
        corners = corners.mean(axis=2, keepdims=True) + (corners - 128) * 0.15
    image = cv2.resize(np.clip(corners, 0, 255), (w, h), interpolation=cv2.INTER_LINEAR)
    for _ in range(rng.integers(0, 14)):
        color = rng.uniform(0, 255, 3).tolist()
        x, y = rng.integers(0, w), rng.integers(0, h)
        if rng.random() < 0.5:
            cv2.rectangle(image, (x, y), (x + rng.integers(5, w // 2), y + rng.integers(5, h // 2)), color, -1)
        elif rng.random() < 0.5:
            cv2.ellipse(image, (int(x), int(y)), (int(rng.integers(4, w // 6)), int(rng.integers(4, h // 6))),
                        float(rng.uniform(0, 180)), 0, 360, color, -1)
        else:
            cv2.line(image, (x, y), (rng.integers(0, w), rng.integers(0, h)), color, int(rng.integers(1, 12)))
    return image


def shirt(rng, image, middle, size):
    """The person behind the cube: a torso with folds, and often a pattern, stripes or lettering."""
    h, w = image.shape[:2]
    x, wide = middle[0] + rng.normal(0, size * 0.4), size * rng.uniform(1.0, 2.2)
    top, bottom = rng.uniform(-0.3, 0.1) * h, h * rng.uniform(0.7, 1.1)
    body = np.array([(x - wide * 0.8, top), (x + wide * 0.8, top), (x + wide, bottom), (x - wide, bottom)])
    mask = np.zeros((h, w), np.uint8)
    cv2.fillConvexPoly(mask, body.astype(np.int32), 255, cv2.LINE_AA)
    # Plain, or close to a cube colour, which is the harder case.
    color = BASE[rng.integers(6)] * rng.uniform(0.5, 1) if rng.random() < 0.35 else rng.uniform(15, 235) + rng.normal(0, 18, 3)
    cloth = np.full((h, w, 3), np.clip(color, 5, 250), np.float32)
    style = rng.random()
    if style < 0.2:  # camouflage and other blotches
        for _ in range(3):
            blobs = cv2.resize(rng.random((10, 18)).astype(np.float32), (w, h), interpolation=cv2.INTER_CUBIC) > 0.62
            cloth[blobs] = np.clip(color * rng.uniform(0.4, 1.5) + rng.normal(0, 12, 3), 0, 255)
    elif style < 0.35:
        step, dark = int(rng.integers(14, 60)), cloth[0, 0] * 0.6
        for y in range(0, h, step):
            cloth[y : y + step // 2] = dark
    if rng.random() < 0.5:
        word = "".join(rng.choice(list("ABCDEHKLMNORSTUVXZ"), rng.integers(1, 9)))
        letters = np.zeros((h, w), np.uint8)
        at = (int(x - wide * rng.uniform(0.2, 0.7)), int(rng.uniform(0.05, 0.6) * h))
        cv2.putText(letters, word, at, int(rng.integers(0, 5)), float(rng.uniform(0.8, 3.2)), 255,
                    int(rng.integers(2, 9)), cv2.LINE_AA)
        ink = letters[:, :, None] / np.float32(255)
        cloth += (rng.uniform(0, 255, 3).astype(np.float32) - cloth) * ink
    folds = cv2.resize(rng.normal(0, 1, (7, 14)).astype(np.float32), (w, h), interpolation=cv2.INTER_CUBIC)
    cloth *= 1 + folds[:, :, None] * rng.uniform(0.03, 0.16)
    np.clip(cloth, 0, 255, out=cloth)
    image += (cloth - image) * (mask[:, :, None] / np.float32(255))  # 32-bit throughout: 64-bit is much slower


def limb(image, mask, points, widths, color):
    """A tapering, rounded shape along some points, shaded like a cylinder."""
    points, widths = np.asarray(points, np.float32), np.asarray(widths, np.float32)
    steps = np.linspace(0, len(points) - 1, 30)
    path = np.stack([np.interp(steps, range(len(points)), points[:, i]) for i in (0, 1)], axis=1)
    radii = np.interp(steps, range(len(points)), widths) / 2
    for scale, shade, shift in ((1.0, 0.72, 0), (0.86, 0.88, 0.05), (0.6, 1.0, 0.12)):
        for (x, y), r in zip(path, radii):
            cv2.circle(image, (int(x), int(y - r * shift)), max(int(r * scale), 1), (color * shade).tolist(), -1, cv2.LINE_AA)
    if mask is not None:
        for (x, y), r in zip(path, radii):
            cv2.circle(mask, (int(x), int(y)), max(int(r), 1), 255, -1)


def hand(rng, image, mask, middle, size, side, skin):
    """One hand gripping from the left (-1) or right (1): forearm, palm, then fingers over the cube."""
    palm = middle + np.array([side * rng.uniform(0.75, 1.15), rng.uniform(-0.1, 0.7)]) * size
    elbow = palm + np.array([side * rng.uniform(2.5, 4), rng.uniform(-2.2, 1.6)]) * size  # out of frame
    limb(image, mask, [elbow, palm], [size * 0.5, size * 0.42], skin * 0.92)
    limb(image, mask, [palm + (0, -size * 0.12), palm + (0, size * 0.2)], [size * 0.5, size * 0.5], skin * 0.95)
    reach, lean, width = rng.uniform(0.15, 0.75), rng.uniform(-0.35, 0.35), size * rng.uniform(0.15, 0.2)
    nail = np.clip(skin * 1.12 + 14, 0, 255)
    for i in range(rng.integers(2, 6)):  # spread down the palm; some stay curled out of sight
        root = palm + np.array([-side * 0.1, -0.28 + i * 0.17]) * size
        tip = root + np.array([-side * (reach + rng.uniform(-0.12, 0.12)), lean + rng.uniform(-0.08, 0.08)]) * size
        knuckle = (root + tip) / 2 + (0, -size * rng.uniform(0.0, 0.14))
        limb(image, mask, [root, knuckle, tip], [width * 1.1, width, width * 0.8], skin * rng.uniform(0.92, 1.05))
        if rng.random() < 0.6:
            cv2.ellipse(image, (int(tip[0]), int(tip[1])), (max(int(width * 0.3), 1), max(int(width * 0.22), 1)),
                        0, 0, 360, nail.tolist(), -1, cv2.LINE_AA)


def sample(rng):
    """Returns (image uint8 HxWx3, keypoints 6x2, visible 6, stickers {face: 9 ids}).

    One in eight has no cube: nothing is visible and there are no stickers.
    """
    w, h = WIDTH * SUPER, HEIGHT * SUPER
    image = background(rng, w, h)

    size = rng.uniform(0.15, 0.36) * w  # cube width on screen
    focal = 1.1 * w
    distance = 3 * focal / size
    center = np.array([rng.uniform(0.3, 0.75) * w, rng.uniform(0.25, 0.82) * h])
    empty = rng.random() < 0.125
    if rng.random() < 0.8:
        shirt(rng, image, center, size)
    scenery = image.copy()
    yaw = rng.uniform(-40, 40) * (1 if rng.random() < 0.9 else 0.3)
    pitch = rng.uniform(18, 72)
    roll = rng.normal(0, 13)
    turn = rotation((0, 0, 1), np.radians(roll)) @ rotation((1, 0, 0), np.radians(pitch)) @ rotation((0, 1, 0), np.radians(yaw))
    offset = (center - (w / 2, h / 2)) * distance / focal

    def project(points):
        p = points @ turn.T
        depth = distance - p[:, 2]
        xy = np.stack([p[:, 0] + offset[0], -p[:, 1] + offset[1]], axis=1)
        return xy * (focal / depth)[:, None] + (w / 2, h / 2)

    palette = np.clip(BASE * rng.uniform(0.85, 1.12, (6, 1)) + rng.normal(0, 10, (6, 3)), 0, 255).astype(np.float32)
    # Bright light lifts the weak channels most, pushing yellow to white and red to orange.
    palette = 255 * (palette / 255) ** (rng.uniform(0.32, 0.8) if rng.random() < 0.6 else rng.uniform(0.8, 1.2))
    if rng.random() < 0.3:  # a solved-looking or nearly solved cube
        chosen = rng.permutation(6)
        stickers = {name: np.full(9, chosen[i]) for i, name in enumerate(FACES)}
        for name in FACES:
            swap = rng.random(9) < rng.choice((0.0, 0.2))
            stickers[name][swap] = rng.integers(0, 6, swap.sum())
    else:
        stickers = {name: rng.integers(0, 6, 9) for name in FACES}

    light = np.array([rng.uniform(-0.6, 0.6), rng.uniform(0.2, 1), rng.uniform(0.3, 1)])
    light /= np.linalg.norm(light)
    cap, logo = rng.uniform(0.4, 0.52), rng.random() < 0.6
    # Most stickerless cubes show hardly any line between pieces, just small holes around the centre.
    seam = rng.uniform(0.65, 0.98) if rng.random() < 0.75 else rng.uniform(0.35, 0.65)
    gap, radius = rng.uniform(0.004, 0.03), rng.uniform(0.02, 0.2)
    outline = rounded_square(0.5 - gap, radius)
    plate = np.array([(-1.5, -1.5), (1.5, -1.5), (1.5, 1.5), (-1.5, 1.5)], np.float32)
    # Now and then a layer is mid-turn.
    layer_axis, layer_side, layer_turn = None, 0, None
    if rng.random() < 0.25:
        layer_axis, layer_side = int(rng.integers(3)), float(rng.choice((-1, 1)))
        layer_angle = rng.uniform(-45, 45)
        layer_turn = rotation(np.eye(3)[layer_axis], np.radians(layer_angle))

    eye = np.array([-offset[0], offset[1], distance])
    polygons = []
    for name, (normal, right, down) in FACES.items():
        for i in range(9):
            u, v = i % 3 - 1, i // 3 - 1
            middle = normal * 1.5 + right * u + down * v
            moving = layer_axis is not None and middle[layer_axis] * layer_side > 0.5
            spin = layer_turn if moving else np.eye(3, dtype=np.float32)
            world_normal = turn @ spin @ normal
            world_middle = turn @ spin @ middle
            if world_normal @ (eye - world_middle) <= 0:
                continue
            shade = 0.62 + 0.45 * max(float(world_normal @ light), 0)
            color = np.clip(palette[stickers[name][i]] * shade, 0, 255)
            # The dark gap behind the piece, then the piece itself.
            tile = np.array([(-0.5, -0.5), (0.5, -0.5), (0.5, 0.5), (-0.5, 0.5)], np.float32)
            body = (middle + tile[:, :1] * right + tile[:, 1:] * down) @ spin.T
            face = (middle + outline[:, :1] * right + outline[:, 1:] * down) @ spin.T
            depth = -float(np.linalg.norm(eye - world_middle))  # far pieces first
            polygons.append((depth, project(body), project(face), color, None))
            if i == 4:
                angles = np.linspace(0, 2 * np.pi, 16)
                ring = (middle + cap * (np.cos(angles)[:, None] * right + np.sin(angles)[:, None] * down)) @ spin.T
                mark = None
                if logo and name == "top":
                    blob = rng.uniform(-0.2, 0.2, (7, 2))
                    mark = (project((middle + blob[:, :1] * right + blob[:, 1:] * down) @ spin.T),
                            rng.uniform(0, 255, 3))
                polygons.append((depth + 1e-3, None, project(ring), np.clip(color * rng.uniform(0.96, 1.05), 0, 255), mark))
                hole = np.array([(-0.09, 0), (0, -0.09), (0.09, 0), (0, 0.09)], np.float32) * rng.uniform(0.5, 1.3)
                for a, b in ((-0.5, -0.5), (0.5, -0.5), (0.5, 0.5), (-0.5, 0.5)):
                    spot = (middle + (hole[:, :1] + a) * right + (hole[:, 1:] + b) * down) @ spin.T
                    polygons.append((1e6 + depth, None, project(spot), color * seam * 0.7, "hole"))

    def points(p):
        return np.round(p * 8).astype(np.int32)

    if empty:
        polygons, layer_axis = [], None
    if layer_axis is not None:  # the dark core seen through a mid-turn layer
        cube = np.array([(x, y, z) for x in (-1.45, 1.45) for y in (-1.45, 1.45) for z in (-1.45, 1.45)], np.float32)
        cv2.fillConvexPoly(image, cv2.convexHull(points(project(cube))), [35.0, 35.0, 35.0], cv2.LINE_AA, 3)

    for _, body, face, color, mark in sorted(polygons, key=lambda p: p[0]):
        if body is not None:
            cv2.fillPoly(image, [points(body)], (color * seam).tolist(), cv2.LINE_AA, 3)
        cv2.fillPoly(image, [points(face)], color.tolist(), cv2.LINE_AA, 3)
        if isinstance(mark, str):
            continue
        if body is None:
            cv2.polylines(image, [points(face)], True, (color * (0.6 + seam * 0.4)).tolist(), 1, cv2.LINE_AA, 3)
        if mark is not None:
            cv2.fillPoly(image, [points(mark[0])], mark[1].tolist(), cv2.LINE_AA, 3)

    corners = np.array(
        [(-1.5, 1.5, -1.5), (1.5, 1.5, -1.5), (1.5, 1.5, 1.5), (-1.5, 1.5, 1.5), (1.5, -1.5, 1.5), (-1.5, -1.5, 1.5)],
        np.float32,
    )
    keypoints = project(corners)

    # Hands: usually both, gripping from the sides.
    cover = np.zeros((h, w), np.uint8)
    red = rng.uniform(95, 245)  # BGR: skin keeps red over green over blue
    green = red * rng.uniform(0.68, 0.86)
    skin = np.array([green * rng.uniform(0.7, 0.92), green, red], np.float32)
    middle = keypoints.mean(axis=0)
    for side in (-1, 1):
        if rng.random() < 0.8:
            hand(rng, image, cover, middle, size, side, skin)

    if rng.random() < 0.35:  # the cube and hands move while the room stays sharp
        moved = np.any(image != scenery, axis=2).astype(np.float32)[:, :, None]
        kernel = streak(rng, int(rng.integers(5, 34)))
        front = cv2.filter2D(image.astype(np.float32) * moved, -1, kernel)
        alpha = cv2.filter2D(moved[:, :, 0], -1, kernel)[:, :, None]
        image = front + scenery * (1 - alpha)

    if empty:
        image = cv2.resize(image.astype(np.float32), (WIDTH, HEIGHT), interpolation=cv2.INTER_AREA)
        return degrade(rng, image), keypoints / SUPER, np.zeros(6, np.float32), {}

    visible = np.ones(6, np.float32)
    for i, (x, y) in enumerate(keypoints):
        if not (0 <= x < w and 0 <= y < h):
            visible[i] = 0
    for name in ("top", "front"):
        normal, right, down = FACES[name]
        cells = np.array([normal * 1.5 + right * (i % 3 - 1) + down * (i // 3 - 1) for i in range(9)])
        spread = np.array([(a, b) for a in np.linspace(-0.38, 0.38, 5) for b in np.linspace(-0.38, 0.38, 5)], np.float32)
        ids = stickers[name].copy()
        for i, cell in enumerate(cells):
            at = project(cell + spread[:, :1] * right + spread[:, 1:] * down).astype(int)
            inside = (at[:, 0] >= 0) & (at[:, 0] < w) & (at[:, 1] >= 0) & (at[:, 1] < h)
            hidden = np.ones(len(at), bool)
            hidden[inside] = cover[at[inside, 1], at[inside, 0]] > 0
            # A sliver beside a finger still shows the colour, so only a sticker that is nearly all hidden counts.
            # A layer that has barely turned still has its stickers in place.
            turned = layer_axis is not None and abs(layer_angle) > 12 and cell[layer_axis] * layer_side > 0.5
            if hidden.mean() > 0.85 or turned:
                ids[i] = COVERED
        stickers[name] = ids

    image = cv2.resize(image.astype(np.float32), (WIDTH, HEIGHT), interpolation=cv2.INTER_AREA)
    image = degrade(rng, image)
    return image, keypoints / SUPER, visible, {name: stickers[name] for name in ("top", "front")}


def streak(rng, length):
    """A motion blur kernel in a random direction."""
    kernel = np.zeros((length, length), np.float32)
    kernel[length // 2] = 1 / length
    spin = cv2.getRotationMatrix2D((length / 2 - 0.5, length / 2 - 0.5), float(rng.uniform(0, 180)), 1)
    kernel = cv2.warpAffine(kernel, spin, (length, length))
    return kernel / max(kernel.sum(), 1e-6)


def degrade(rng, image):
    """Webcam trouble: colour casts, blown-out or dim light, haze, motion blur, noise, compression."""
    cast = rng.uniform(0.85, 1.15, 3).astype(np.float32)
    light, noise = rng.random(), 7
    if light < 0.4:
        gain = rng.uniform(1.1, 1.9)  # overexposed: the brightest colours clip
    elif light < 0.6:  # a dim room, lit blue by the window
        gain, noise = rng.uniform(0.35, 0.7), 11
        cast = cast * np.array([1.12, 1.0, 0.92], np.float32)
    else:
        gain = rng.uniform(0.7, 1.2)
    image = np.clip(image * cast * gain, 0, 255)
    lift = rng.uniform(0, 70) if rng.random() < 0.5 else 0
    image = lift + image * (1 - lift / 255)
    image = 255 * (np.clip(image, 0, 255) / 255) ** rng.uniform(0.7, 1.4)
    image = image.astype(np.uint8)
    if rng.random() < 0.15:  # the whole camera shakes
        image = cv2.filter2D(image, -1, streak(rng, int(rng.integers(3, 10))))
    elif rng.random() < 0.5:
        image = cv2.GaussianBlur(image, (0, 0), float(rng.uniform(0.3, 1.4)))
    noisy = image + rng.normal(0, rng.uniform(0, noise), image.shape)
    image = np.clip(noisy, 0, 255).astype(np.uint8)
    if rng.random() < 0.6:
        image = cv2.imdecode(cv2.imencode(".jpg", image, [cv2.IMWRITE_JPEG_QUALITY, int(rng.integers(35, 95))])[1], 1)
    return image


FACE_SIZE = 96
FACE_CORNERS = {"top": (0, 1, 2, 3), "front": (3, 2, 4, 5)}  # keypoint ids, clockwise


def flatten(image, quad, size=FACE_SIZE):
    """Warps one face to a square, with a little margin so a slightly wrong corner still works."""
    m = size / 16
    target = np.array([(m, m), (size - m, m), (size - m, size - m), (m, size - m)], np.float32)
    transform = cv2.getPerspectiveTransform(np.asarray(quad, np.float32), target)
    return cv2.warpPerspective(image, transform, (size, size), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
