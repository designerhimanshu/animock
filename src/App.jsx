import { useState, useEffect, useRef } from 'react'
import * as THREE from 'three'
import gifshot from 'gifshot'
import { CSS3DRenderer, CSS3DObject } from 'three/examples/jsm/renderers/CSS3DRenderer.js'

const gradients = [
  'radial-gradient( circle farthest-corner at 8.3% 21.6%,  rgba(252,92,125,1) 13.1%, rgba(106,130,251,1) 90% )',
  'radial-gradient( circle farthest-corner at 12.8% 28%,  rgba(206,155,243,1) 0%, rgba(142,229,247,1) 90% )',
  'linear-gradient( 111.6deg,  rgba(114,167,232,1) 9.4%, rgba(253,129,82,1) 43.9%, rgba(253,129,82,1) 54.8%, rgba(249,202,86,1) 86.3% )',
  'radial-gradient( circle 342px at 0% 55.7%,  rgba(185,251,192,1) 0%, rgba(255,214,165,1) 80.7% )',
  'linear-gradient( 109.6deg,  rgba(247,237,7,1) 11.2%, rgba(0,168,219,1) 100.2% )',
  'radial-gradient( circle farthest-corner at 10% 20%,  rgba(20,12,239,1) 0%, rgba(198,253,249,1) 90% )'
]

const processImage = (image, settings) => {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  
  const { borderRadius, borderThickness, borderColor } = settings
  
  canvas.width = image.width
  canvas.height = image.height
  
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  
  if (borderRadius > 0) {
    const r = Math.min(borderRadius, canvas.width / 2, canvas.height / 2)
    ctx.beginPath()
    ctx.moveTo(r, 0)
    ctx.lineTo(canvas.width - r, 0)
    ctx.quadraticCurveTo(canvas.width, 0, canvas.width, r)
    ctx.lineTo(canvas.width, canvas.height - r)
    ctx.quadraticCurveTo(canvas.width, canvas.height, canvas.width - r, canvas.height)
    ctx.lineTo(r, canvas.height)
    ctx.quadraticCurveTo(0, canvas.height, 0, canvas.height - r)
    ctx.lineTo(0, r)
    ctx.quadraticCurveTo(0, 0, r, 0)
    ctx.closePath()
    ctx.clip()
  }
  
  ctx.drawImage(image, 0, 0)
  
  if (borderThickness > 0) {
    const r = Math.min(borderRadius, canvas.width / 2, canvas.height / 2)
    ctx.beginPath()
    ctx.moveTo(r, 0)
    ctx.lineTo(canvas.width - r, 0)
    ctx.quadraticCurveTo(canvas.width, 0, canvas.width, r)
    ctx.lineTo(canvas.width, canvas.height - r)
    ctx.quadraticCurveTo(canvas.width, canvas.height, canvas.width - r, canvas.height)
    ctx.lineTo(r, canvas.height)
    ctx.quadraticCurveTo(0, canvas.height, 0, canvas.height - r)
    ctx.lineTo(0, r)
    ctx.quadraticCurveTo(0, 0, r, 0)
    ctx.closePath()
    
    ctx.lineWidth = borderThickness * 2 // Stroke is centered, so double it to make visual thickness correct if clipped? Wait, if clipped, half is outside and ignored. So double it makes sense if we want the full thickness inside!
    ctx.strokeStyle = borderColor
    ctx.stroke()
  }
  
  return canvas
}

function App() {
  const [figmaToken, setFigmaToken] = useState(localStorage.getItem('figma_token') || '')
  const [figmaLink, setFigmaLink] = useState('')
  
  const [designType, setDesignType] = useState('figma')
  const [figmaImageUrl, setFigmaImageUrl] = useState('')
  const [uploadedImageUrl, setUploadedImageUrl] = useState('')

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const [currentFrame, setCurrentFrame] = useState(1)
  const [frames, setFrames] = useState({
    1: { tiltX: 0, tiltY: 0, spin: 0, zoom: 1, posX: 0, posY: 0, borderRadius: 0, borderThickness: 0, borderColor: '#000000', bgType: 'gradient', bgColor: '#ffffff', bgGradient: gradients[0], bgImage: null },
    2: { tiltX: 0, tiltY: 0, spin: 0, zoom: 1, posX: 0, posY: 0, borderRadius: 0, borderThickness: 0, borderColor: '#000000', bgType: 'gradient', bgColor: '#ffffff', bgGradient: gradients[1], bgImage: null },
  })

  const [imageAspect, setImageAspect] = useState(1)
  const [baseZoom, setBaseZoom] = useState(1)

  const [animating, setAnimating] = useState(false)
  const [animatedSettings, setAnimatedSettings] = useState({ ...frames[1], progress: 0 })
  const animationRef = useRef(null)

  const canvasContainerRef = useRef(null)
  const canvasRef = useRef(null)
  const sceneRef = useRef(null)
  const cameraRef = useRef(null)
  const rendererRef = useRef(null)
  const cssRendererRef = useRef(null)
  const planeRef = useRef(null)
  const textureRef = useRef(null)

  const [exporting, setExporting] = useState(false)
  const [exportProgress, setExportProgress] = useState(0)

  const rawImageRef = useRef(null)
  const processCanvasRef = useRef(null)

  const [isDragging, setIsDragging] = useState(false)
  const [startPointer, setStartPointer] = useState({ x: 0, y: 0 })

  const currentImageUrl = designType === 'figma' ? figmaImageUrl : uploadedImageUrl

  const getProgressStyle = (value, min, max) => {
    const percentage = ((value - min) / (max - min)) * 100
    return {
      background: `linear-gradient(to right, #555 0%, #555 ${percentage}%, #e5e7eb ${percentage}%, #e5e7eb 100%)`
    }
  }

  const getBgStyle = (frame) => {
    if (frame.bgType === 'color') {
      return { backgroundColor: frame.bgColor, backgroundImage: 'none' }
    } else if (frame.bgType === 'gradient') {
      return { backgroundImage: frame.bgGradient }
    } else if (frame.bgType === 'image' && frame.bgImage) {
      return { backgroundImage: `url(${frame.bgImage})`, backgroundSize: 'cover', backgroundPosition: 'center' }
    }
    return { backgroundColor: '#eaeaea' }
  }

  const getBgStyles = () => {
    if (animating) {
      return {
        style1: getBgStyle(frames[1]),
        style2: getBgStyle(frames[2]),
        opacity: animatedSettings.progress
      }
    }
    const currentStyle = getBgStyle(frames[currentFrame])
    return {
      style1: currentStyle,
      style2: currentStyle,
      opacity: 0
    }
  }

  const saveToken = (token) => {
    const trimmedToken = token.trim()
    setFigmaToken(trimmedToken)
    localStorage.setItem('figma_token', trimmedToken)
  }

  const [identifiedComponents, setIdentifiedComponents] = useState({ buttons: [], numbers: [], biggestText: null, navs: [] })
  const [mainFrameBox, setMainFrameBox] = useState(null)

  const findNodeById = (node, id) => {
    const normalizedId = id.replace('-', ':')
    if (node.id === id || node.id === normalizedId) return node
    if (node.children) {
      for (const child of node.children) {
        const found = findNodeById(child, id)
        if (found) return found
      }
    }
    return null
  }

  const searchComponents = (node, results = { buttons: [], numbers: [], biggestText: null, navs: [] }) => {
    if (!node) return results
    if (node.visible === false) return results

    if (node.type === 'TEXT') {
      if (/\d/.test(node.characters)) {
        results.numbers.push(node)
      }

      const fontSize = node.style?.fontSize || 0
      if (!results.biggestText || fontSize > (results.biggestText.style?.fontSize || 0)) {
        results.biggestText = node
      }
    }

    if (node.name && node.name.toLowerCase().includes('button')) {
      results.buttons.push(node)
    }

    if (node.name && (node.name.toLowerCase().includes('nav') || node.name.toLowerCase().includes('menu') || node.name.toLowerCase().includes('sidebar'))) {
      results.navs.push(node)
    }

    if (node.children) {
      node.children.forEach(child => searchComponents(child, results))
    }

    return results
  }

  const fetchFigmaImage = async () => {
    console.log('fetchFigmaImage called')
    setLoading(true)
    setError('')
    setFigmaImageUrl('')
    setLayers({})
    setIdentifiedComponents({ buttons: [], numbers: [], biggestText: null, navs: [] })
    setMainFrameBox(null)
    rawImageRef.current = null
    if (planeRef.current) planeRef.current.visible = false

    try {
      const url = new URL(figmaLink)
      const pathParts = url.pathname.split('/')
      const fileKey = pathParts[2]
      const mainNodeId = url.searchParams.get('node-id')

      if (!fileKey || !mainNodeId) {
        throw new Error('Invalid Figma link. Must contain file key and node-id.')
      }

      const fileResponse = await fetch(`https://api.figma.com/v1/files/${fileKey}`, {
        headers: {
          'X-Figma-Token': figmaToken
        }
      })
      const fileData = await fileResponse.json()
      console.log('Figma File Structure:', fileData)

      const mainNode = findNodeById(fileData.document, mainNodeId)
      console.log('Found main node:', mainNode)

      let autoNodeIds = []
      if (mainNode) {
        setMainFrameBox(mainNode.absoluteBoundingBox)
        
        const components = searchComponents(mainNode)
        console.log('Identified Components:', components)
        setIdentifiedComponents(components)

        components.buttons.forEach(node => autoNodeIds.push(node.id))
        components.numbers.forEach(node => autoNodeIds.push(node.id))
        if (components.biggestText) autoNodeIds.push(components.biggestText.id)
        components.navs.forEach(node => autoNodeIds.push(node.id))
      }

      let allIds = [mainNodeId, ...autoNodeIds]
      allIds = [...new Set(allIds)]
      console.log('All IDs to fetch:', allIds)

      const idsParam = allIds.join(',')

      const response = await fetch(`https://api.figma.com/v1/images/${fileKey}?ids=${idsParam}&scale=2`, {
        headers: {
          'X-Figma-Token': figmaToken
        }
      })

      console.log('Figma API response status:', response.status)
      const data = await response.json()
      console.log('Figma API response data:', data)

      if (data.err) {
        throw new Error(data.err)
      }

      const newLayers = {}
      allIds.forEach(id => {
        const imgUrl = data.images[id] || data.images[id.replace('-', ':')]
        if (imgUrl) {
          newLayers[id] = imgUrl
        }
      })

      setLayers(newLayers)

      const mainImgUrl = newLayers[mainNodeId]
      if (!mainImgUrl) {
        throw new Error('Main image not found for this node ID.')
      }

      setFigmaImageUrl(mainImgUrl)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  const handleControlChange = (key, value) => {
    setFrames(prev => ({
      ...prev,
      [currentFrame]: {
        ...prev[currentFrame],
        [key]: key === 'borderColor' || key === 'bgGradient' || key === 'bgType' || key === 'bgColor' || key === 'bgImage' ? value : parseFloat(value)
      }
    }))
  }

  const resetControl = (key) => {
    let defaultValue = 0
    if (key === 'zoom') defaultValue = 1
    if (key === 'borderColor') defaultValue = '#000000'
    if (key === 'bgGradient') defaultValue = gradients[0]
    if (key === 'bgType') defaultValue = 'gradient'
    if (key === 'bgColor') defaultValue = '#ffffff'
    if (key === 'bgImage') defaultValue = null

    setFrames(prev => ({
      ...prev,
      [currentFrame]: {
        ...prev[currentFrame],
        [key]: defaultValue
      }
    }))
  }

  const resetAllControls = () => {
    setFrames(prev => ({
      ...prev,
      [currentFrame]: {
        tiltX: 0,
        tiltY: 0,
        spin: 0,
        zoom: 1,
        posX: 0,
        posY: 0,
        borderRadius: 0,
        borderThickness: 0,
        borderColor: '#000000',
        bgType: 'gradient',
        bgColor: '#ffffff',
        bgGradient: gradients[0],
        bgImage: null
      }
    }))
  }

  const copyFrame = (from, to) => {
    setFrames(prev => ({
      ...prev,
      [to]: { ...prev[from] }
    }))
  }

  const interpolate = (start, end, progress) => {
    return start + (end - start) * progress
  }

  const interpolateColor = (color1, color2, factor) => {
    const r1 = parseInt(color1.slice(1, 3), 16)
    const g1 = parseInt(color1.slice(3, 5), 16)
    const b1 = parseInt(color1.slice(5, 7), 16)

    const r2 = parseInt(color2.slice(1, 3), 16)
    const g2 = parseInt(color2.slice(3, 5), 16)
    const b2 = parseInt(color2.slice(5, 7), 16)

    const r = Math.round(r1 + (r2 - r1) * factor)
    const g = Math.round(g1 + (g2 - g1) * factor)
    const b = Math.round(b1 + (b2 - b1) * factor)

    return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`
  }

  const playAnimation = (onComplete) => {
    if (animating) return
    setAnimating(true)
    
    const duration = 2000
    const startTime = performance.now()

    const animate = (currentTime) => {
      const elapsed = currentTime - startTime
      const progress = Math.min(elapsed / duration, 1)

      const f1 = frames[1]
      const f2 = frames[2]

      const currentSettings = {
        tiltX: interpolate(f1.tiltX, f2.tiltX, progress),
        tiltY: interpolate(f1.tiltY, f2.tiltY, progress),
        spin: interpolate(f1.spin, f2.spin, progress),
        zoom: interpolate(f1.zoom, f2.zoom, progress),
        posX: interpolate(f1.posX, f2.posX, progress),
        posY: interpolate(f1.posY, f2.posY, progress),
        borderRadius: interpolate(f1.borderRadius, f2.borderRadius, progress),
        borderThickness: interpolate(f1.borderThickness, f2.borderThickness, progress),
        borderColor: interpolateColor(f1.borderColor, f2.borderColor, progress),
        progress: progress
      }

      setAnimatedSettings(currentSettings)

      if (progress < 1) {
        animationRef.current = requestAnimationFrame(animate)
      } else {
        setAnimating(false)
        if (onComplete) onComplete()
      }
    }

    animationRef.current = requestAnimationFrame(animate)
  }

  const exportVideo = async (format = 'webm') => {
    if (!rendererRef.current || !currentImageUrl) return
    setExporting(true)

    const f1 = frames[1]
    const f2 = frames[2]
    const framesCount = 60 // Match GIF for smoothness
    
    const plane = planeRef.current
    const renderer = rendererRef.current
    const scene = sceneRef.current
    const camera = cameraRef.current

    // Save original size and aspect
    const originalWidth = renderer.domElement.width
    const originalHeight = renderer.domElement.height
    const originalAspect = camera.aspect

    // Force High Resolution (1080p height, width based on aspect)
    const targetHeight = 1080
    const targetWidth = Math.round(targetHeight * (originalWidth / originalHeight))
    
    // Resize renderer and camera for high-res export
    renderer.setSize(targetWidth, targetHeight, false)
    camera.aspect = targetWidth / targetHeight
    camera.updateProjectionMatrix()

    const stream = renderer.domElement.captureStream(30)
    
    let mimeType = 'video/webm'
    let extension = 'webm'
    
    if (format === 'mp4') {
      if (MediaRecorder.isTypeSupported('video/mp4;codecs=h264')) {
        mimeType = 'video/mp4;codecs=h264'
        extension = 'mp4'
      } else if (MediaRecorder.isTypeSupported('video/mp4')) {
        mimeType = 'video/mp4'
        extension = 'mp4'
      } else {
        alert('MP4 export is not supported by your browser. Falling back to WebM.')
      }
    }

    const recorder = new MediaRecorder(stream, { 
      mimeType,
      videoBitsPerSecond: 8000000 // 8 Mbps for high quality 1080p
    })
    const chunks = []
    
    recorder.ondataavailable = (e) => chunks.push(e.data)
    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: mimeType })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `mockup-animation.${extension}`
      a.click()
      URL.revokeObjectURL(url)
      setExporting(false)
    }

    // Helper to draw gradients
    const drawGradient = (ctx, gradientStr, width, height) => {
      const gradientIndex = gradients.indexOf(gradientStr)
      let grad = 'white'
      const maxRadius = Math.max(width, height)
      
      if (gradientIndex === 0) {
        grad = ctx.createRadialGradient(width * 0.083, height * 0.216, 0, width * 0.083, height * 0.216, maxRadius)
        grad.addColorStop(0.131, 'rgba(252,92,125,1)')
        grad.addColorStop(0.9, 'rgba(106,130,251,1)')
      } else if (gradientIndex === 1) {
        grad = ctx.createRadialGradient(width * 0.128, height * 0.28, 0, width * 0.128, height * 0.28, maxRadius)
        grad.addColorStop(0, 'rgba(206,155,243,1)')
        grad.addColorStop(0.9, 'rgba(142,229,247,1)')
      } else if (gradientIndex === 2) {
        grad = ctx.createLinearGradient(0, 0, width, height)
        grad.addColorStop(0.094, 'rgba(114,167,232,1)')
        grad.addColorStop(0.439, 'rgba(253,129,82,1)')
        grad.addColorStop(0.548, 'rgba(253,129,82,1)')
        grad.addColorStop(0.863, 'rgba(249,202,86,1)')
      } else if (gradientIndex === 3) {
        grad = ctx.createRadialGradient(0, height * 0.557, 0, 0, height * 0.557, 342)
        grad.addColorStop(0, 'rgba(185,251,192,1)')
        grad.addColorStop(0.807, 'rgba(255,214,165,1)')
      } else if (gradientIndex === 4) {
        grad = ctx.createLinearGradient(0, 0, width, height)
        grad.addColorStop(0.112, 'rgba(247,237,7,1)')
        grad.addColorStop(1.0, 'rgba(0,168,219,1)')
      } else if (gradientIndex === 5) {
        grad = ctx.createRadialGradient(width * 0.1, height * 0.2, 0, width * 0.1, height * 0.2, maxRadius)
        grad.addColorStop(0, 'rgba(20,12,239,1)')
        grad.addColorStop(0.9, 'rgba(198,253,249,1)')
      }
      
      ctx.fillStyle = grad
      ctx.fillRect(0, 0, width, height)
    }

    // Setup background in Three.js scene for export at high res
    const bgCanvas = document.createElement('canvas')
    bgCanvas.width = targetWidth
    bgCanvas.height = targetHeight
    const ctx = bgCanvas.getContext('2d')
    
    const bgTexture = new THREE.CanvasTexture(bgCanvas)
    const oldBg = scene.background
    scene.background = bgTexture

    recorder.start()

    // Manual render loop to ensure frames are captured
    for (let i = 0; i <= framesCount; i++) {
      const progress = i / framesCount
      
      // Draw background (cross-fade)
      ctx.clearRect(0, 0, targetWidth, targetHeight)
      
      ctx.globalAlpha = 1.0
      drawGradient(ctx, f1.bgGradient, targetWidth, targetHeight)
      
      ctx.globalAlpha = progress
      drawGradient(ctx, f2.bgGradient, targetWidth, targetHeight)
      
      ctx.globalAlpha = 1.0 // Reset
      
      bgTexture.needsUpdate = true

      const zoomMultiplier = interpolate(f1.zoom, f2.zoom, progress)
      const actualZoom = baseZoom * zoomMultiplier
      
      const settings = {
        tiltX: interpolate(f1.tiltX, f2.tiltX, progress),
        tiltY: interpolate(f1.tiltY, f2.tiltY, progress),
        spin: interpolate(f1.spin, f2.spin, progress),
        posX: interpolate(f1.posX, f2.posX, progress),
        posY: interpolate(f1.posY, f2.posY, progress),
        borderRadius: interpolate(f1.borderRadius, f2.borderRadius, progress),
        borderThickness: interpolate(f1.borderThickness, f2.borderThickness, progress),
        borderColor: interpolateColor(f1.borderColor, f2.borderColor, progress),
      }

      let scaleX = actualZoom
      let scaleY = actualZoom / imageAspect

      if (rawImageRef.current) {
        const processedCanvas = processImage(rawImageRef.current, settings)
        scaleX = actualZoom * (processedCanvas.width / rawImageRef.current.width)
        scaleY = (actualZoom / imageAspect) * (processedCanvas.height / rawImageRef.current.height)

        if (textureRef.current) {
          textureRef.current.image = processedCanvas
          textureRef.current.needsUpdate = true
        }
      }

      plane.rotation.x = THREE.MathUtils.degToRad(settings.tiltX)
      plane.rotation.y = THREE.MathUtils.degToRad(settings.tiltY)
      plane.rotation.z = THREE.MathUtils.degToRad(settings.spin)
      plane.position.x = settings.posX
      plane.position.y = settings.posY
      plane.scale.set(scaleX, scaleY, 1)

      renderer.clear()
      renderer.render(scene, camera)

      await new Promise(resolve => setTimeout(resolve, 1000 / 30)) // 30 FPS
    }

    // Add pause at the end (30 frames = 1 second)
    for (let i = 0; i < 30; i++) {
      renderer.clear()
      renderer.render(scene, camera)
      await new Promise(resolve => setTimeout(resolve, 1000 / 30))
    }

    recorder.stop()
    
    // Restore scene background
    scene.background = oldBg 
    
    // Restore original size and aspect
    renderer.setSize(originalWidth, originalHeight, false)
    camera.aspect = originalAspect
    camera.updateProjectionMatrix()

    // Restore scene state to current frame
    const restoreSettings = frames[currentFrame]
    const actualZoomRestore = baseZoom * restoreSettings.zoom
    let scaleXRestore = actualZoomRestore
    let scaleYRestore = actualZoomRestore / imageAspect

    if (rawImageRef.current) {
      const processedCanvas = processImage(rawImageRef.current, restoreSettings)
      scaleXRestore = actualZoomRestore * (processedCanvas.width / rawImageRef.current.width)
      scaleYRestore = (actualZoomRestore / imageAspect) * (processedCanvas.height / rawImageRef.current.height)
      
      if (textureRef.current) {
        textureRef.current.image = processedCanvas
        textureRef.current.needsUpdate = true
      }
    }

    plane.rotation.x = THREE.MathUtils.degToRad(restoreSettings.tiltX)
    plane.rotation.y = THREE.MathUtils.degToRad(restoreSettings.tiltY)
    plane.rotation.z = THREE.MathUtils.degToRad(restoreSettings.spin)
    plane.position.x = restoreSettings.posX
    plane.position.y = restoreSettings.posY
    plane.scale.set(scaleXRestore, scaleYRestore, 1)
    renderer.render(scene, camera)
  }

  const exportPNG = () => {
    if (!rendererRef.current || !currentImageUrl) return
    const canvas = rendererRef.current.domElement
    const dataUrl = canvas.toDataURL('image/png')
    const a = document.createElement('a')
    a.href = url
    a.download = `mockup-frame-${currentFrame}.png`
    a.click()
  }

  const exportGIF = async () => {
    if (!rendererRef.current || !currentImageUrl) return
    setExporting(true)
    setExportProgress(0)

    // Load the latest image to avoid stale reference
    const img = new Image()
    img.src = currentImageUrl
    await new Promise(resolve => img.onload = resolve)

    const f1 = frames[1]
    const f2 = frames[2]
    const framesCount = 60 // Increased for smoother animation
    const frameImages = []

    const plane = planeRef.current
    const renderer = rendererRef.current
    const scene = sceneRef.current
    const camera = cameraRef.current

    const width = renderer.domElement.width
    const height = renderer.domElement.height

    // Cap resolution at 800px wide for faster processing
    let exportWidth = width
    let exportHeight = height
    const maxWidth = 1200
    
    if (exportWidth > maxWidth) {
      const scale = maxWidth / exportWidth
      exportWidth = maxWidth
      exportHeight = Math.round(exportHeight * scale)
    }

    const tempCanvas = document.createElement('canvas')
    tempCanvas.width = exportWidth
    tempCanvas.height = exportHeight
    const tempCtx = tempCanvas.getContext('2d')

    for (let i = 0; i <= framesCount; i++) {
      const progress = i / framesCount
      
      const zoomMultiplier = interpolate(f1.zoom, f2.zoom, progress)
      const actualZoom = baseZoom * zoomMultiplier
      
      const settings = {
        tiltX: interpolate(f1.tiltX, f2.tiltX, progress),
        tiltY: interpolate(f1.tiltY, f2.tiltY, progress),
        spin: interpolate(f1.spin, f2.spin, progress),
        posX: interpolate(f1.posX, f2.posX, progress),
        posY: interpolate(f1.posY, f2.posY, progress),
        borderRadius: interpolate(f1.borderRadius, f2.borderRadius, progress),
        borderThickness: interpolate(f1.borderThickness, f2.borderThickness, progress),
        borderColor: interpolateColor(f1.borderColor, f2.borderColor, progress),
        bgGradient: f1.bgGradient
      }

      let scaleX = actualZoom
      let scaleY = actualZoom / imageAspect

      if (img) {
        const processedCanvas = processImage(img, settings)
        
        scaleX = actualZoom * (processedCanvas.width / img.width)
        scaleY = (actualZoom / imageAspect) * (processedCanvas.height / img.height)

        if (textureRef.current) {
          textureRef.current.image = processedCanvas
          textureRef.current.needsUpdate = true
        }
      }

      plane.rotation.x = THREE.MathUtils.degToRad(settings.tiltX)
      plane.rotation.y = THREE.MathUtils.degToRad(settings.tiltY)
      plane.rotation.z = THREE.MathUtils.degToRad(settings.spin)
      plane.position.x = settings.posX
      plane.position.y = settings.posY
      
      plane.scale.set(scaleX, scaleY, 1)

      // Clear background and render scene
      renderer.clear()
      renderer.render(scene, camera)

      // Composite background and 3D scene on smaller canvas
      tempCtx.clearRect(0, 0, exportWidth, exportHeight)
      
      // Draw background gradient
      const gradientIndex = gradients.indexOf(settings.bgGradient)
      let grad = 'white'
      const maxRadius = Math.max(exportWidth, exportHeight)
      
      if (gradientIndex === 0) {
        grad = tempCtx.createRadialGradient(exportWidth * 0.083, exportHeight * 0.216, 0, exportWidth * 0.083, exportHeight * 0.216, maxRadius)
        grad.addColorStop(0.131, 'rgba(252,92,125,1)')
        grad.addColorStop(0.9, 'rgba(106,130,251,1)')
      } else if (gradientIndex === 1) {
        grad = tempCtx.createRadialGradient(exportWidth * 0.128, exportHeight * 0.28, 0, exportWidth * 0.128, exportHeight * 0.28, maxRadius)
        grad.addColorStop(0, 'rgba(206,155,243,1)')
        grad.addColorStop(0.9, 'rgba(142,229,247,1)')
      } else if (gradientIndex === 2) {
        grad = tempCtx.createLinearGradient(0, 0, exportWidth, exportHeight)
        grad.addColorStop(0.094, 'rgba(114,167,232,1)')
        grad.addColorStop(0.439, 'rgba(253,129,82,1)')
        grad.addColorStop(0.548, 'rgba(253,129,82,1)')
        grad.addColorStop(0.863, 'rgba(249,202,86,1)')
      } else if (gradientIndex === 3) {
        grad = tempCtx.createRadialGradient(0, exportHeight * 0.557, 0, 0, exportHeight * 0.557, 342)
        grad.addColorStop(0, 'rgba(185,251,192,1)')
        grad.addColorStop(0.807, 'rgba(255,214,165,1)')
      } else if (gradientIndex === 4) {
        grad = tempCtx.createLinearGradient(0, 0, exportWidth, exportHeight)
        grad.addColorStop(0.112, 'rgba(247,237,7,1)')
        grad.addColorStop(1.0, 'rgba(0,168,219,1)')
      } else if (gradientIndex === 5) {
        grad = tempCtx.createRadialGradient(exportWidth * 0.1, exportHeight * 0.2, 0, exportWidth * 0.1, exportHeight * 0.2, maxRadius)
        grad.addColorStop(0, 'rgba(20,12,239,1)')
        grad.addColorStop(0.9, 'rgba(198,253,249,1)')
      }
      
      tempCtx.fillStyle = grad
      tempCtx.fillRect(0, 0, exportWidth, exportHeight)
      
      // Draw the rendered WebGL canvas on top, scaled down explicitly
      tempCtx.drawImage(renderer.domElement, 0, 0, width, height, 0, 0, exportWidth, exportHeight)

      const dataUrl = tempCanvas.toDataURL('image/png')
      frameImages.push(dataUrl)
      
      setExportProgress(Math.round((i / framesCount) * 100))
      
      await new Promise(resolve => setTimeout(resolve, 10))
    }

    // Add delay at the end by duplicating the last frame
    const lastFrameUrl = frameImages[frameImages.length - 1]
    const delayFrames = 60 // ~1.8 seconds at 0.03s interval
    for (let i = 0; i < delayFrames; i++) {
      frameImages.push(lastFrameUrl)
    }

    // Restore scene to current frame state
    const currentSettings = frames[currentFrame]
    const actualZoom = baseZoom * currentSettings.zoom
    
    let scaleX = actualZoom
    let scaleY = actualZoom / imageAspect

    if (img) {
      const processedCanvas = processImage(img, currentSettings)
      scaleX = actualZoom * (processedCanvas.width / img.width)
      scaleY = (actualZoom / imageAspect) * (processedCanvas.height / img.height)
      
      if (textureRef.current) {
        textureRef.current.image = processedCanvas
        textureRef.current.needsUpdate = true
      }
    }

    plane.rotation.x = THREE.MathUtils.degToRad(currentSettings.tiltX)
    plane.rotation.y = THREE.MathUtils.degToRad(currentSettings.tiltY)
    plane.rotation.z = THREE.MathUtils.degToRad(currentSettings.spin)
    plane.position.x = currentSettings.posX
    plane.position.y = currentSettings.posY
    plane.scale.set(scaleX, scaleY, 1)
    renderer.render(scene, camera)

    setExportProgress(101) // Signal that we are encoding

    gifshot.createGIF({
      images: frameImages,
      gifWidth: exportWidth,
      gifHeight: exportHeight,
      interval: 0.03, // Reduced for smoother animation
      sampleInterval: 5, // High quality
      dither: true, // Smooth gradients
    }, (obj) => {
      if (!obj.error) {
        const image = obj.image;
        const a = document.createElement('a')
        a.href = image
        a.download = 'mockup-animation.gif'
        a.click()
      } else {
        setError('GIF creation failed.')
      }
      setExporting(false)
      setExportProgress(0)
    });
  }

  // Initialize Three.js
  useEffect(() => {
    if (!canvasRef.current || !canvasContainerRef.current) return

    const scene = new THREE.Scene()
    sceneRef.current = scene

    const camera = new THREE.PerspectiveCamera(75, 1, 0.1, 2000)
    camera.position.set(0, 0, 1000)
    camera.lookAt(0, 0, 0)
    cameraRef.current = camera

    const renderer = new THREE.WebGLRenderer({ 
      canvas: canvasRef.current, 
      antialias: true, 
      alpha: true, 
      preserveDrawingBuffer: true 
    })
    renderer.setPixelRatio(window.devicePixelRatio)
    rendererRef.current = renderer

    const cssRenderer = new CSS3DRenderer()
    cssRenderer.domElement.style.position = 'absolute'
    cssRenderer.domElement.style.top = '0'
    cssRenderer.domElement.style.pointerEvents = 'none'
    canvasContainerRef.current.appendChild(cssRenderer.domElement)
    cssRendererRef.current = cssRenderer

    const geometry = new THREE.PlaneGeometry(1, 1)
    const material = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, transparent: true })
    const plane = new THREE.Mesh(geometry, material)
    plane.position.set(0, 0, 0)
    plane.visible = false
    scene.add(plane)
    planeRef.current = plane

    const animate = () => {
      requestAnimationFrame(animate)
      renderer.render(scene, camera)
      cssRenderer.render(scene, camera)
    }
    animate()

    const resizeObserver = new ResizeObserver((entries) => {
      for (let entry of entries) {
        const { width, height } = entry.contentRect
        if (width > 0 && height > 0) {
          camera.aspect = width / height
          camera.updateProjectionMatrix()
          renderer.setSize(width, height, false)
          cssRenderer.setSize(width, height)
          camera.lookAt(0, 0, 0)

          if (rawImageRef.current) {
            const aspect = rawImageRef.current.width / rawImageRef.current.height
            const fov = 75
            const z = 1000
            const visibleHeight = 2 * Math.tan((fov * Math.PI) / 180 / 2) * z
            const canvasAspect = width / height
            const visibleWidth = visibleHeight * canvasAspect

            const scaleToFitWidth = (0.7 * visibleWidth) / 1
            const scaleToFitHeight = (0.7 * visibleHeight) / (1 / aspect)
            const defaultZoom = Math.min(scaleToFitWidth, scaleToFitHeight)

            setBaseZoom(defaultZoom)
          }
        }
      }
    })
    resizeObserver.observe(canvasContainerRef.current)

    return () => {
      resizeObserver.disconnect()
      renderer.dispose()
      if (canvasContainerRef.current && cssRenderer.domElement) {
        canvasContainerRef.current.removeChild(cssRenderer.domElement)
      }
    }
  }, [])

  // Load texture AND calculate base zoom immediately
  useEffect(() => {
    if (!currentImageUrl || !planeRef.current || !canvasContainerRef.current) return

    const loader = new THREE.TextureLoader()
    loader.load(currentImageUrl, (texture) => {
      texture.colorSpace = THREE.SRGBColorSpace
      textureRef.current = texture
      rawImageRef.current = texture.image

      const image = texture.image
      const aspect = image.width / image.height
      setImageAspect(aspect)

      const width = canvasContainerRef.current.clientWidth
      const height = canvasContainerRef.current.clientHeight
      
      const fov = 75
      const z = 1000
      const visibleHeight = 2 * Math.tan((fov * Math.PI) / 180 / 2) * z
      const canvasAspect = width / height
      const visibleWidth = visibleHeight * canvasAspect

      const scaleToFitWidth = (0.7 * visibleWidth) / 1
      const scaleToFitHeight = (0.7 * visibleHeight) / (1 / aspect)
      const defaultZoom = Math.min(scaleToFitWidth, scaleToFitHeight)

      console.log('Calculated base zoom on load:', defaultZoom)
      setBaseZoom(defaultZoom)

      const processedCanvas = processImage(image, frames[currentFrame])
      texture.image = processedCanvas
      texture.needsUpdate = true
      planeRef.current.material.map = texture
      planeRef.current.material.needsUpdate = true
      planeRef.current.visible = true
    })
  }, [currentImageUrl])

  const cameraSettings = animating ? animatedSettings : frames[currentFrame]

  useEffect(() => {
    if (!planeRef.current || exporting) return

    const plane = planeRef.current
    
    const actualZoom = baseZoom * cameraSettings.zoom
    
    let scaleX = actualZoom
    let scaleY = actualZoom / imageAspect

    if (rawImageRef.current && textureRef.current) {
      const processedCanvas = processImage(rawImageRef.current, cameraSettings)
      
      scaleX = actualZoom * (processedCanvas.width / rawImageRef.current.width)
      scaleY = (actualZoom / imageAspect) * (processedCanvas.height / rawImageRef.current.height)
      
      textureRef.current.image = processedCanvas
      textureRef.current.needsUpdate = true
    }
    
    plane.rotation.x = THREE.MathUtils.degToRad(cameraSettings.tiltX)
    plane.rotation.y = THREE.MathUtils.degToRad(cameraSettings.tiltY)
    plane.rotation.z = THREE.MathUtils.degToRad(cameraSettings.spin)
    
    plane.position.x = cameraSettings.posX
    plane.position.y = cameraSettings.posY 
    
    plane.scale.set(scaleX, scaleY, 1)
  }, [cameraSettings, exporting, imageAspect, baseZoom])



  // Pointer Event Handlers for Panning
  const handlePointerDown = (e) => {
    if (!currentImageUrl || animating || exporting) return
    setIsDragging(true)
    setStartPointer({ x: e.clientX, y: e.clientY })
    e.target.setPointerCapture(e.pointerId)
  }

  const handlePointerMove = (e) => {
    if (!isDragging) return

    const dx = e.clientX - startPointer.x
    const dy = e.clientY - startPointer.y

    setStartPointer({ x: e.clientX, y: e.clientY })

    const width = canvasContainerRef.current.clientWidth
    const height = canvasContainerRef.current.clientHeight

    const fov = 75
    const z = 1000
    const visibleHeight = 2 * Math.tan((fov * Math.PI) / 180 / 2) * z
    const unitsPerPixel = visibleHeight / height

    const deltaX = dx * unitsPerPixel
    const deltaY = -dy * unitsPerPixel

    setFrames(prev => ({
      ...prev,
      [currentFrame]: {
        ...prev[currentFrame],
        posX: prev[currentFrame].posX + deltaX,
        posY: prev[currentFrame].posY + deltaY
      }
    }))
  }

  const handlePointerUp = (e) => {
    setIsDragging(false)
    e.target.releasePointerCapture(e.pointerId)
  }

  const bg = getBgStyles()

  return (
    <div className="flex h-screen w-screen bg-[#f9f9fb] text-[#333] p-8 gap-8 box-border">
      {/* Left Controls Box */}
      <div className="w-80 flex-shrink-0 border border-gray-200 rounded-lg bg-white shadow-sm p-6 overflow-y-auto flex flex-col gap-6">
        <h1 className="text-4xl font-bold text-[#1a1a1a] text-center tracking-wider" style={{ fontFamily: 'Megrim, cursive' }}>ANIMOCK</h1>
        
        {/* Design Source Toggle */}
        <div className="flex items-center justify-between gap-2">
          <label className="text-sm text-gray-600">Design Source</label>
          <div className="inline-flex bg-gray-100 rounded-full p-0.5 text-xs font-medium">
            {['image', 'figma'].map(type => (
              <button
                key={type}
                onClick={() => setDesignType(type)}
                className={`px-3 py-1 rounded-full transition-colors ${designType === type ? 'bg-white shadow-sm text-[#333]' : 'text-gray-500 hover:text-[#333]'}`}
              >
                {type === 'image' ? 'Image' : 'Figma'}
              </button>
            ))}
          </div>
        </div>

        {/* Design Controls based on Type */}
        {designType === 'image' && (
          <div className="flex flex-col gap-2">
            <label className="text-xs text-gray-500">Upload Mockup Image</label>
            <label className="cursor-pointer bg-white border border-gray-300 rounded px-3 py-1.5 text-xs text-center hover:bg-gray-50 transition-colors">
              Upload Image
              <input 
                type="file" 
                accept="image/*"
                onChange={(e) => {
                  const file = e.target.files[0]
                  if (file) {
                    const reader = new FileReader()
                    reader.onloadend = () => {
                      setUploadedImageUrl(reader.result)
                    }
                    reader.readAsDataURL(file)
                  }
                }}
                className="hidden"
              />
            </label>
          </div>
        )}

        {designType === 'figma' && (
          <div className="flex flex-col gap-3">
            {/* Figma Token Input */}
            <div className="flex flex-col gap-1">
              <label className="text-xs text-gray-500">Figma Token</label>
              <input 
                type="password" 
                placeholder="Enter PAT..." 
                value={figmaToken}
                onChange={(e) => saveToken(e.target.value)}
                className="bg-white border border-gray-300 rounded px-2 py-1 text-xs focus:outline-none focus:border-[#555]"
              />
            </div>

            {/* Figma Link Input */}
            <div className="flex flex-col gap-1">
              <label className="text-xs text-gray-500">Figma Link</label>
              <input 
                type="text" 
                placeholder="Enter frame link..." 
                value={figmaLink}
                onChange={(e) => setFigmaLink(e.target.value)}
                className="bg-white border border-gray-300 rounded px-2 py-1 text-xs focus:outline-none focus:border-[#555]"
              />
            </div>

            <button 
              onClick={fetchFigmaImage}
              disabled={loading || !figmaToken || !figmaLink}
              className="bg-[#555] text-white rounded px-3 py-1.5 text-xs hover:bg-[#333] transition-colors disabled:bg-gray-300 disabled:cursor-not-allowed mt-1"
            >
              {loading ? 'Fetching...' : 'Fetch Frame'}
            </button>
          </div>
        )}

        {error && <p className="text-red-500 text-sm">{error}</p>}

        {/* Frame Selector */}
        <div className="flex gap-2">
          <button 
            onClick={() => setCurrentFrame(1)}
            className={`flex-1 py-2 text-sm rounded font-medium ${currentFrame === 1 ? 'bg-[#555] text-white' : 'bg-white border border-gray-300 text-[#333]'}`}
          >
            Frame 1
          </button>
          <button 
            onClick={() => setCurrentFrame(2)}
            className={`flex-1 py-2 text-sm rounded font-medium ${currentFrame === 2 ? 'bg-[#555] text-white' : 'bg-white border border-gray-300 text-[#333]'}`}
          >
            Frame 2
          </button>
        </div>

        <div className="flex gap-2 text-xs justify-between">
          <button onClick={() => copyFrame(1, 2)} className="text-gray-500 hover:text-[#333]">Copy 1 to 2</button>
          <button onClick={() => copyFrame(2, 1)} className="text-gray-500 hover:text-[#333]">Copy 2 to 1</button>
        </div>

        {/* Controls */}
        <div className="flex flex-col gap-5">
          {/* Tilt X */}
          <div className="flex flex-col gap-2">
            <div className="flex justify-between text-sm">
              <span className="text-gray-600 cursor-pointer hover:text-[#333] hover:font-medium transition-all" onClick={() => resetControl('tiltX')} title="Click to reset">Tilt X</span>
              <span className="font-mono">{cameraSettings.tiltX.toFixed(0)}°</span>
            </div>
            <input 
              type="range" 
              min="-90" 
              max="90" 
              value={frames[currentFrame].tiltX} 
              onChange={(e) => handleControlChange('tiltX', e.target.value)} 
              style={getProgressStyle(frames[currentFrame].tiltX, -90, 90)}
              disabled={animating || exporting} 
            />
          </div>

          {/* Tilt Y */}
          <div className="flex flex-col gap-2">
            <div className="flex justify-between text-sm">
              <span className="text-gray-600 cursor-pointer hover:text-[#333] hover:font-medium transition-all" onClick={() => resetControl('tiltY')} title="Click to reset">Tilt Y</span>
              <span className="font-mono">{cameraSettings.tiltY.toFixed(0)}°</span>
            </div>
            <input 
              type="range" 
              min="-90" 
              max="90" 
              value={frames[currentFrame].tiltY} 
              onChange={(e) => handleControlChange('tiltY', e.target.value)} 
              style={getProgressStyle(frames[currentFrame].tiltY, -90, 90)}
              disabled={animating || exporting} 
            />
          </div>

          {/* Spin */}
          <div className="flex flex-col gap-2">
            <div className="flex justify-between text-sm">
              <span className="text-gray-600 cursor-pointer hover:text-[#333] hover:font-medium transition-all" onClick={() => resetControl('spin')} title="Click to reset">Spin</span>
              <span className="font-mono">{cameraSettings.spin.toFixed(0)}°</span>
            </div>
            <input 
              type="range" 
              min="-180" 
              max="180" 
              value={frames[currentFrame].spin} 
              onChange={(e) => handleControlChange('spin', e.target.value)} 
              style={getProgressStyle(frames[currentFrame].spin, -180, 180)}
              disabled={animating || exporting} 
            />
          </div>

          {/* Zoom */}
          <div className="flex flex-col gap-2">
            <div className="flex justify-between text-sm">
              <span className="text-gray-600 cursor-pointer hover:text-[#333] hover:font-medium transition-all" onClick={() => resetControl('zoom')} title="Click to reset">Zoom</span>
              <span className="font-mono">{cameraSettings.zoom.toFixed(2)}x</span>
            </div>
            <input 
              type="range" 
              min="0.1" 
              max="1.9" 
              step="0.05" 
              value={frames[currentFrame].zoom} 
              onChange={(e) => handleControlChange('zoom', e.target.value)} 
              style={getProgressStyle(frames[currentFrame].zoom, 0.1, 1.9)}
              disabled={animating || exporting} 
            />
          </div>

          {/* Position X */}
          <div className="flex flex-col gap-2">
            <div className="flex justify-between text-sm">
              <span className="text-gray-600 cursor-pointer hover:text-[#333] hover:font-medium transition-all" onClick={() => resetControl('posX')} title="Click to reset">Position X</span>
              <span className="font-mono">{cameraSettings.posX.toFixed(0)}px</span>
            </div>
            <input 
              type="range" 
              min="-1000" 
              max="1000" 
              value={frames[currentFrame].posX} 
              onChange={(e) => handleControlChange('posX', e.target.value)} 
              style={getProgressStyle(frames[currentFrame].posX, -1000, 1000)}
              disabled={animating || exporting} 
            />
          </div>

          {/* Position Y */}
          <div className="flex flex-col gap-2">
            <div className="flex justify-between text-sm">
              <span className="text-gray-600 cursor-pointer hover:text-[#333] hover:font-medium transition-all" onClick={() => resetControl('posY')} title="Click to reset">Position Y</span>
              <span className="font-mono">{cameraSettings.posY.toFixed(0)}px</span>
            </div>
            <input 
              type="range" 
              min="-1000" 
              max="1000" 
              value={frames[currentFrame].posY} 
              onChange={(e) => handleControlChange('posY', e.target.value)} 
              style={getProgressStyle(frames[currentFrame].posY, -1000, 1000)}
              disabled={animating || exporting} 
            />
          </div>

          {/* Border Radius */}
          <div className="flex flex-col gap-2">
            <div className="flex justify-between text-sm">
              <span className="text-gray-600 cursor-pointer hover:text-[#333] hover:font-medium transition-all" onClick={() => resetControl('borderRadius')} title="Click to reset">Border Radius</span>
              <span className="font-mono">{cameraSettings.borderRadius.toFixed(0)}px</span>
            </div>
            <input 
              type="range" 
              min="0" 
              max="100" 
              value={frames[currentFrame].borderRadius} 
              onChange={(e) => handleControlChange('borderRadius', e.target.value)} 
              style={getProgressStyle(frames[currentFrame].borderRadius, 0, 100)}
              disabled={animating || exporting} 
            />
          </div>

          {/* Background Type Toggle */}
          <div className="flex items-center justify-between gap-2">
            <label className="text-sm text-gray-600">Background</label>
            <div className="inline-flex bg-gray-100 rounded-full p-0.5 text-xs font-medium">
              {['color', 'gradient', 'image'].map(type => (
                <button
                  key={type}
                  onClick={() => handleControlChange('bgType', type)}
                  className={`px-3 py-1 rounded-full transition-colors ${frames[currentFrame].bgType === type ? 'bg-white shadow-sm text-[#333]' : 'text-gray-500 hover:text-[#333]'}`}
                >
                  {type === 'color' ? 'Color' : type === 'gradient' ? 'Gradient' : 'Image'}
                </button>
              ))}
            </div>
          </div>

          {/* Background Controls based on Type */}
          {frames[currentFrame].bgType === 'color' && (
            <div className="flex flex-col gap-2">
              <label className="text-xs text-gray-500">Color</label>
              <input 
                type="color" 
                value={frames[currentFrame].bgColor} 
                onChange={(e) => handleControlChange('bgColor', e.target.value)} 
                className="w-full h-8 cursor-pointer rounded border border-gray-300 bg-white"
              />
            </div>
          )}

          {frames[currentFrame].bgType === 'gradient' && (
            <div className="flex flex-col gap-2">
              <label className="text-xs text-gray-500">Gradient Preset</label>
              <select 
                value={frames[currentFrame].bgGradient}
                onChange={(e) => handleControlChange('bgGradient', e.target.value)}
                className="bg-white border border-gray-300 rounded px-2 py-1 text-xs focus:outline-none focus:border-[#555]"
              >
                {gradients.map((grad, index) => (
                  <option key={index} value={grad}>
                    Preset {index + 1}
                  </option>
                ))}
              </select>
            </div>
          )}

          {frames[currentFrame].bgType === 'image' && (
            <div className="flex flex-col gap-2">
              <label className="text-xs text-gray-500">Upload Background Image</label>
              <label className="cursor-pointer bg-white border border-gray-300 rounded px-3 py-1.5 text-xs text-center hover:bg-gray-50 transition-colors">
                Upload Image
                <input 
                  type="file" 
                  accept="image/*"
                  onChange={(e) => {
                    const file = e.target.files[0]
                    if (file) {
                      const reader = new FileReader()
                      reader.onloadend = () => {
                        handleControlChange('bgImage', reader.result)
                      }
                      reader.readAsDataURL(file)
                    }
                  }}
                  className="hidden"
                />
              </label>
            </div>
          )}

          {/* Reset All Button */}
          <div className="flex justify-end">
            <button 
              onClick={resetAllControls}
              className="text-xs text-gray-500 hover:text-[#333] cursor-pointer"
            >
              Reset All
            </button>
          </div>
        </div>

        {/* Animation Controls & Export */}
        <div className="flex flex-col gap-2">
          <button 
            onClick={() => playAnimation()}
            disabled={animating || exporting || !currentImageUrl}
            className="bg-green-600 text-white rounded px-4 py-2 text-sm hover:bg-green-700 transition-colors disabled:bg-gray-300 disabled:cursor-not-allowed"
          >
            {animating ? 'Playing...' : 'Play Animation'}
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button 
              onClick={exportVideo}
              disabled={animating || exporting || !currentImageUrl}
              className="flex items-center justify-center gap-1 bg-white border border-gray-300 text-[#333] rounded px-3 py-2 text-xs hover:bg-gray-50 transition-colors disabled:bg-gray-50 disabled:text-gray-400 disabled:cursor-not-allowed"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
              <span>{exporting ? '...' : 'WebM'}</span>
            </button>

            <button 
              onClick={exportGIF}
              disabled={animating || exporting || !currentImageUrl}
              className="flex items-center justify-center gap-1 bg-white border border-gray-300 text-[#333] rounded px-3 py-2 text-xs hover:bg-gray-50 transition-colors disabled:bg-gray-50 disabled:text-gray-400 disabled:cursor-not-allowed"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
              <span>{exporting ? (exportProgress > 100 ? 'Encoding...' : `${exportProgress}%`) : 'GIF'}</span>
            </button>
          </div>

          <button 
            onClick={exportPNG}
            disabled={animating || exporting || !currentImageUrl}
            className="flex items-center justify-center gap-1 bg-white border border-gray-300 text-[#333] rounded px-4 py-2 text-xs hover:bg-gray-50 transition-colors disabled:bg-gray-50 disabled:text-gray-400 disabled:cursor-not-allowed"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
            <span>Export Current Frame (PNG)</span>
          </button>
        </div>
      </div>

      {/* Right Canvas Box */}
      <div className="flex-grow border border-gray-200 rounded-lg bg-[#eaeaea] shadow-sm overflow-hidden flex items-center justify-center relative">
        {/* Background Div 1 */}
        <div style={bg.style1} className="absolute inset-0" />
        {/* Background Div 2 (for cross-fade) */}
        <div style={{ ...bg.style2, opacity: bg.opacity }} className="absolute inset-0" />
        
        <div 
          ref={canvasContainerRef} 
          className="w-full h-full flex items-center justify-center overflow-hidden relative z-10 cursor-move"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={handlePointerUp}
        >
          <canvas ref={canvasRef} className="w-full h-full" />
          {!currentImageUrl && <p className="text-gray-400 absolute">Canvas Area (Enter Figma link or upload image)</p>}
        </div>
      </div>
    </div>
  )
}

export default App
