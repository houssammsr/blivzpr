import { type SVGProps } from 'react'
import Image from 'next/image'

export default function Monday(props: SVGProps<SVGSVGElement>) {
    return (
        <Image 
            src="/Monday.svg"
            alt="Monday"
            width={32}
            height={32}
            className="size-8"
        />
    )
}
