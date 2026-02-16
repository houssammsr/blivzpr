import { type SVGProps } from 'react'
import Image from 'next/image'

export default function HubSpot(props: SVGProps<SVGSVGElement>) {
    return (
        <Image 
            src="/HubSpot.svg"
            alt="HubSpot"
            width={32}
            height={32}
            className="size-8"
        />
    )
}
