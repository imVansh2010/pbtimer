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
    [(225, 228, 228), (40, 225, 235), (60, 205, 60), (210, 110, 30), (45, 45, 225), (30, 135, 250)],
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


def finger(image, mask, start, end, width, color):
    """A capsule with a lighter core, drawn into both the image and the cover mask."""
    start, end = tuple(map(int, start)), tuple(map(int, end))
    for scale, shade in ((1.0, 0.82), (0.6, 1.0)):
        cv2.line(image, start, end, (color * shade).tolist(), max(int(width * scale), 1), cv2.LINE_AA)
    cv2.line(mask, start, end, 255, int(width))


def sample(rng):
    """Returns (image uint8 HxWx3, keypoints 6x2, visible 6, stickers {face: 9 ids})."""
    w, h = WIDTH * SUPER, HEIGHT * SUPER
    image = background(rng, w, h)

    size = rng.uniform(0.15, 0.36) * w  # cube width on screen
    focal = 1.1 * w
    distance = 3 * focal / size
    center = np.array([rng.uniform(0.3, 0.75) * w, rng.uniform(0.25, 0.7) * h])
    yaw = rng.uniform(-40, 40) * (1 if rng.random() < 0.9 else 0.3)
    pitch = rng.uniform(18, 72)
    roll = rng.normal(0, 9)
    turn = rotation((0, 0, 1), np.radians(roll)) @ rotation((1, 0, 0), np.radians(pitch)) @ rotation((0, 1, 0), np.radians(yaw))
    offset = (center - (w / 2, h / 2)) * distance / focal

    def project(points):
        p = points @ turn.T
        depth = distance - p[:, 2]
        xy = np.stack([p[:, 0] + offset[0], -p[:, 1] + offset[1]], axis=1)
        return xy * (focal / depth)[:, None] + (w / 2, h / 2)

    palette = np.clip(BASE * rng.uniform(0.85, 1.12, (6, 1)) + rng.normal(0, 10, (6, 3)), 0, 255).astype(np.float32)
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
    cap, logo = rng.uniform(0.3, 0.48), rng.random() < 0.6
    gap, radius = rng.uniform(0.01, 0.05), rng.uniform(0.06, 0.22)
    outline = rounded_square(0.5 - gap, radius)
    plate = np.array([(-1.5, -1.5), (1.5, -1.5), (1.5, 1.5), (-1.5, 1.5)], np.float32)
    # Now and then a layer is mid-turn.
    layer_axis, layer_side, layer_turn = None, 0, None
    if rng.random() < 0.25:
        layer_axis, layer_side = int(rng.integers(3)), float(rng.choice((-1, 1)))
        layer_turn = rotation(np.eye(3)[layer_axis], np.radians(rng.uniform(-45, 45)))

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
                polygons.append((depth + 1e-3, None, project(ring), np.clip(color * rng.uniform(0.93, 1.1), 0, 255), mark))

    def points(p):
        return np.round(p * 8).astype(np.int32)

    if layer_axis is not None:  # the dark core seen through a mid-turn layer
        cube = np.array([(x, y, z) for x in (-1.45, 1.45) for y in (-1.45, 1.45) for z in (-1.45, 1.45)], np.float32)
        cv2.fillConvexPoly(image, cv2.convexHull(points(project(cube))), [35.0, 35.0, 35.0], cv2.LINE_AA, 3)

    for _, body, face, color, mark in sorted(polygons, key=lambda p: p[0]):
        if body is not None:
            cv2.fillPoly(image, [points(body)], (color * 0.45).tolist(), cv2.LINE_AA, 3)
        cv2.fillPoly(image, [points(face)], color.tolist(), cv2.LINE_AA, 3)
        if body is None:
            cv2.polylines(image, [points(face)], True, (color * 0.85).tolist(), 1, cv2.LINE_AA, 3)
        if mark is not None:
            cv2.fillPoly(image, [points(mark[0])], mark[1].tolist(), cv2.LINE_AA, 3)

    corners = np.array(
        [(-1.5, 1.5, -1.5), (1.5, 1.5, -1.5), (1.5, 1.5, 1.5), (-1.5, 1.5, 1.5), (1.5, -1.5, 1.5), (-1.5, -1.5, 1.5)],
        np.float32,
    )
    keypoints = project(corners)

    # Hands: fingers reach in from the sides or below, plus the odd one across the top.
    cover = np.zeros((h, w), np.uint8)
    red = rng.uniform(95, 245)  # BGR: skin keeps red over green over blue
    green = red * rng.uniform(0.68, 0.86)
    skin = np.array([green * rng.uniform(0.7, 0.92), green, red], np.float32)
    middle = keypoints.mean(axis=0)
    for _ in range(rng.integers(0, 7)):
        angle = rng.choice((rng.uniform(-0.6, 0.6), rng.uniform(2.5, 3.8), rng.uniform(1.1, 2.0)))
        away = np.array([np.cos(angle), np.sin(angle)])
        start = middle + away * size * rng.uniform(0.9, 1.6)
        end = middle + away * size * rng.uniform(0.1, 0.75) + rng.normal(0, size * 0.18, 2)
        width = size * rng.uniform(0.16, 0.32)
        finger(image, cover, start, end, width, skin)
        if rng.random() < 0.6:  # the palm behind it, clear of the cube
            palm = start + away * size * 0.35
            cv2.ellipse(image, (int(palm[0]), int(palm[1])), (int(size * 0.45), int(size * 0.3)),
                        float(np.degrees(angle)), 0, 360, (skin * 0.85).tolist(), -1, cv2.LINE_AA)
            finger(image, cover, palm, start, width * 1.2, skin)

    visible = np.ones(6, np.float32)
    for i, (x, y) in enumerate(keypoints):
        if not (0 <= x < w and 0 <= y < h):
            visible[i] = 0
    for name in ("top", "front"):
        normal, right, down = FACES[name]
        cells = np.array([normal * 1.5 + right * (i % 3 - 1) + down * (i // 3 - 1) for i in range(9)])
        spread = np.array([(a, b) for a in (-0.25, 0, 0.25) for b in (-0.25, 0, 0.25)], np.float32)
        ids = stickers[name].copy()
        for i, cell in enumerate(cells):
            at = project(cell + spread[:, :1] * right + spread[:, 1:] * down).astype(int)
            inside = (at[:, 0] >= 0) & (at[:, 0] < w) & (at[:, 1] >= 0) & (at[:, 1] < h)
            hidden = np.ones(len(at), bool)
            hidden[inside] = cover[at[inside, 1], at[inside, 0]] > 0
            if hidden.mean() > 0.55 or (layer_axis is not None and cell[layer_axis] * layer_side > 0.5):
                ids[i] = COVERED
        stickers[name] = ids

    image = cv2.resize(image, (WIDTH, HEIGHT), interpolation=cv2.INTER_AREA)
    image = degrade(rng, image)
    return image, keypoints / SUPER, visible, {name: stickers[name] for name in ("top", "front")}


def degrade(rng, image):
    """Webcam trouble: colour casts, washed-out light, motion blur, noise, compression."""
    image = image * rng.uniform(0.85, 1.15, 3).astype(np.float32) * rng.uniform(0.65, 1.3)
    lift = rng.uniform(0, 90) if rng.random() < 0.6 else 0
    image = lift + image * (1 - lift / 255)
    image = 255 * (np.clip(image, 0, 255) / 255) ** rng.uniform(0.7, 1.4)
    image = image.astype(np.uint8)
    if rng.random() < 0.35:
        length = int(rng.integers(3, 14))
        kernel = np.zeros((length, length), np.float32)
        kernel[length // 2] = 1 / length
        spin = cv2.getRotationMatrix2D((length / 2 - 0.5, length / 2 - 0.5), float(rng.uniform(0, 180)), 1)
        kernel = cv2.warpAffine(kernel, spin, (length, length))
        image = cv2.filter2D(image, -1, kernel / max(kernel.sum(), 1e-6))
    elif rng.random() < 0.5:
        image = cv2.GaussianBlur(image, (0, 0), float(rng.uniform(0.3, 1.4)))
    noisy = image + rng.normal(0, rng.uniform(0, 7), image.shape)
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
