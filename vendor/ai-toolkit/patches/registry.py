# Only load the model plugin included with the command-line trainer.
# Wan 2.1 is registered directly by toolkit.util.get_model.
from .z_image import ZImageModel

AI_TOOLKIT_MODELS = [ZImageModel]
